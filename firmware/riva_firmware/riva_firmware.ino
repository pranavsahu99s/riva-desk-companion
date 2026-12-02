// =====================================================================
//  PROJECT RIVA - RTOS FIRMWARE v2.1
//  ESP32-S3-WROOM-1-N16R8 (16MB Flash, 8MB PSRAM) / classic ESP32 DevKit
//  Dual-Core FreeRTOS | Autonomous Quadruped Controller
//
//  This is the "Spinal Cord" — it handles real-time motor control,
//  sensor reflexes, audio playback, and WebSocket communication.
//  A phone/laptop app ("The Cortex") sends commands over WebSocket.
//
//  Built on the open-source Sesame robot platform (Apache-2.0):
//  github.com/dorianborian/sesame-robot  (face-bitmaps.h is from that project)
// =====================================================================

// ========================= INCLUDES =========================
#include <WiFi.h>
#include <ArduinoWebsockets.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_VL53L0X.h>
#include <driver/i2s.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SH110X.h>
#include "face-bitmaps.h"
#include "secrets.h"   // WIFI_SSID, WIFI_PASSWORD, AP_SSID, AP_PASSWORD (copy secrets.example.h)
#include "pins.h"      // pin map, selected by target chip
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/stream_buffer.h"
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

// ========================= USER CONFIGURATION =========================
// WiFi and fallback access-point credentials live in secrets.h
#define WIFI_TIMEOUT_MS 15000       // 15 seconds before giving up on WiFi

// WebSocket server port:
#define WS_PORT         81

// ========================= PIN DEFINITIONS =========================
// See pins.h: ESP32-S3 build uses the S3 map, classic ESP32 uses the DevKit map.
#define SCREEN_WIDTH  128
#define SCREEN_HEIGHT 64

// ========================= SERVO CONFIGURATION =========================
// PCA9685 port mapping: [Hip, Knee] per leg
//   Ports 0,1 = Front-Left (FL)
//   Ports 2,3 = Front-Right (FR)
//   Ports 4,5 = Back-Left (BL)
//   Ports 6,7 = Back-Right (BR)
#define SERVO_MIN_PULSE 150   // Pulse for 0 degrees
#define SERVO_MAX_PULSE 600   // Pulse for 180 degrees
#define SERVO_FREQ      50    // 50Hz for standard servos

// Direction multipliers to handle mirrored left/right mounting
// Index order: [FL, FR, BL, BR]
const int HIP_DIR[4]  = { 1, -1,  1, -1};
const int KNEE_DIR[4] = { -1, 1,  1, -1};

// Hip port numbers for each leg
const uint8_t HIP_PORT[4]  = {0, 2, 4, 6};
const uint8_t KNEE_PORT[4] = {1, 3, 5, 7};

// Servo angle limits (safety clamp)
#define SERVO_MIN_ANGLE 0
#define SERVO_MAX_ANGLE 180

// ========================= RTOS CONFIGURATION =========================
#define ACTION_QUEUE_SIZE   10
#if CONFIG_IDF_TARGET_ESP32S3
#define AUDIO_BUFFER_SIZE   65536   // 64KB ring buffer (S3 has PSRAM headroom)
#else
#define AUDIO_BUFFER_SIZE   32768   // 32KB ring buffer (classic ESP32 safe size)
#endif
#define AUDIO_TRIGGER_BYTES 256     // Smaller trigger for ultra-low latency
#define HEARTBEAT_INTERVAL  10000   // 10 seconds between heartbeat prints

// Emergency stop obstacle threshold (millimeters)
#define OBSTACLE_THRESHOLD_MM 100

// Distance sensor: probed at boot, skipped automatically if not wired
#define ENABLE_TOF            true

// ========================= HARDWARE OBJECTS =========================
Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver(0x40);
Adafruit_MPU6050 mpu;
Adafruit_VL53L0X lox = Adafruit_VL53L0X();

// OLED Display (I2C on the S3 build, SPI on the classic DevKit build)
#if OLED_USE_I2C
Adafruit_SH1106G oled(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);
#else
Adafruit_SH1106G oled(SCREEN_WIDTH, SCREEN_HEIGHT, &SPI, OLED_DC, OLED_RST, OLED_CS);
#endif
bool hasOLED = false;

// Face animation state (shared between tasks, protected by volatiles)
volatile char displayEmotion[16] = "happy";  // Current emotion from AI
volatile bool isSpeaking = false;             // True while audio is being played
volatile unsigned long lastAudioMs = 0;       // Timestamp of last audio data received

// Face bitmap lookup: maps emotion name -> static face + talking face
struct EmotionFace {
  const char* name;
  const unsigned char* staticFace;   // Resting face for this emotion
  const unsigned char* talkingFace;  // Mouth-open face for this emotion
};

// These reference bitmaps from face-bitmaps.h (copied from sesame-robot-main)
const EmotionFace emotionFaces[] = {
  { "happy",    epd_bitmap_happy,     epd_bitmap_talk_happy },
  { "sad",      epd_bitmap_sad,       epd_bitmap_talk_sad },
  { "angry",    epd_bitmap_angry,     epd_bitmap_talk_angry },
  { "excited",  epd_bitmap_excited,   epd_bitmap_talk_excited },
  { "sleepy",   epd_bitmap_sleepy,    epd_bitmap_talk_sleepy },
  { "love",     epd_bitmap_love,      epd_bitmap_talk_love },
  { "curious",  epd_bitmap_confused,  epd_bitmap_talk_confused },
  { "confused", epd_bitmap_confused,  epd_bitmap_talk_confused },
  { "thinking", epd_bitmap_thinking,  epd_bitmap_talk_thinking },
  { "surprised",epd_bitmap_surprised, epd_bitmap_talk_surprised },
};
const int NUM_EMOTION_FACES = sizeof(emotionFaces) / sizeof(emotionFaces[0]);

// WebSocket server and client
using namespace websockets;
WebsocketsServer wsServer;
WebsocketsClient activeClient;
bool clientConnected = false;

// ========================= RTOS IPC OBJECTS =========================
QueueHandle_t       actionQueue   = NULL;
StreamBufferHandle_t audioBuffer  = NULL;
SemaphoreHandle_t   eStopMutex   = NULL;

// ========================= GLOBAL STATE =========================
// Hardware presence flags (set during boot, read-only after)
bool hasPWM = false;
bool hasMPU = false;
bool hasToF = false;

// Emergency stop flag (protected by mutex)
volatile bool emergencyStop = false;

// Cliff interrupt: the ISR timestamps the edge and wakes Task_Sensors at once,
// instead of waiting for the next 20 ms poll.
TaskHandle_t sensorTaskHandle = NULL;
volatile uint32_t cliffEdgeMicros = 0;

void IRAM_ATTR onCliffEdge() {
  cliffEdgeMicros = micros();
  BaseType_t higherPriorityWoken = pdFALSE;
  if (sensorTaskHandle) vTaskNotifyGiveFromISR(sensorTaskHandle, &higherPriorityWoken);
  portYIELD_FROM_ISR(higherPriorityWoken);
}

// Sensor readings (updated by Task_Sensors, read by Task_Heartbeat)
volatile bool lastCliffL   = false;
volatile bool lastCliffR   = false;
volatile int  lastToFmm    = 9999;

// Uptime counter
unsigned long bootTime = 0;

// ========================= COMMAND STRUCT =========================
// This is what flows through the actionQueue from WebSocket to Kinematics
struct RobotCommand {
  char  action[32];     // e.g. "stand", "sit", "walk_forward"
  char  emotion[16];    // e.g. "happy", "sad" (for future OLED face)
  float speed;          // Movement speed multiplier (0.5 = slow, 2.0 = fast)
};

// =====================================================================
//  SECTION 1: UTILITY FUNCTIONS
// =====================================================================

// Thread-safe setter for emergencyStop
void setEmergencyStop(bool value) {
  if (xSemaphoreTake(eStopMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    emergencyStop = value;
    xSemaphoreGive(eStopMutex);
  }
}

// Thread-safe getter for emergencyStop
bool getEmergencyStop() {
  bool val = false;
  if (xSemaphoreTake(eStopMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    val = emergencyStop;
    xSemaphoreGive(eStopMutex);
  }
  return val;
}

// =====================================================================
//  SECTION 2: KINEMATICS ENGINE
// =====================================================================

// Clamp an integer to a range
int clampAngle(int angle) {
  if (angle < SERVO_MIN_ANGLE) return SERVO_MIN_ANGLE;
  if (angle > SERVO_MAX_ANGLE) return SERVO_MAX_ANGLE;
  return angle;
}

// Move a single servo joint on the PCA9685
// port: PCA9685 channel (0-7)
// angle: desired angle in degrees (0-180, where 90 = center)
// direction: +1 or -1 to mirror for left/right side mounting
void moveJoint(uint8_t port, int angle, int direction) {
  if (!hasPWM) return;                // No servo driver connected
  if (getEmergencyStop()) return;     // Reflex override

  // Apply direction mirroring: if direction=-1, angle 45 becomes 135
  int mappedAngle = ((angle - 90) * direction) + 90;
  mappedAngle = clampAngle(mappedAngle);

  // Convert angle to PCA9685 pulse width
  int pulse = map(mappedAngle, 0, 180, SERVO_MIN_PULSE, SERVO_MAX_PULSE);
  pwm.setPWM(port, 0, pulse);
}

// Move a specific leg's hip and knee to target angles
// legIndex: 0=FL, 1=FR, 2=BL, 3=BR
void moveLeg(int legIndex, int hipAngle, int kneeAngle) {
  moveJoint(HIP_PORT[legIndex],  hipAngle,  HIP_DIR[legIndex]);
  moveJoint(KNEE_PORT[legIndex], kneeAngle, KNEE_DIR[legIndex]);
}

// Set ALL servos to neutral 90 degrees (safe hold position)
void neutralAllServos() {
  if (!hasPWM) return;
  for (int i = 0; i < 4; i++) {
    int hipPulse  = map(90, 0, 180, SERVO_MIN_PULSE, SERVO_MAX_PULSE);
    int kneePulse = map(90, 0, 180, SERVO_MIN_PULSE, SERVO_MAX_PULSE);
    pwm.setPWM(HIP_PORT[i],  0, hipPulse);
    pwm.setPWM(KNEE_PORT[i], 0, kneePulse);
  }
}

// ========================= POSE LIBRARY =========================

void poseStand() {
  // Standing straight up (calibrated T-position at 90 degrees)
  for (int i = 0; i < 4; i++) {
    moveLeg(i, 90, 90);
  }
}

void poseSit() {
  // Knees outwards (45 degrees based on test)
  for (int i = 0; i < 4; i++) {
    moveLeg(i, 90, 45);
  }
}

void poseRest() {
  // Relaxed/Sitting position
  poseSit();
}

void poseRaiseLeg() {
  // Raise Front-Right leg (FR = index 1)
  // 90 is plant, 45 is lift outwards
  moveLeg(1, 45, 45);
}

void poseDance() {
  // Knee wiggle dance requested by user
  for (int rep = 0; rep < 3; rep++) {
    if (getEmergencyStop()) return;
    
    // State 1: Left knees INWARD (135), Right knees OUTWARD (45)
    // Left legs: FL=0, BL=2. Right legs: FR=1, BR=3.
    moveLeg(0, 90, 135); // FL knee in
    moveLeg(2, 90, 135); // BL knee in
    moveLeg(1, 90, 45);  // FR knee out
    moveLeg(3, 90, 45);  // BR knee out
    vTaskDelay(pdMS_TO_TICKS(400));

    if (getEmergencyStop()) return;
    
    // State 2: Left knees OUTWARD (45), Right knees INWARD (135)
    moveLeg(0, 90, 45);  // FL knee out
    moveLeg(2, 90, 45);  // BL knee out
    moveLeg(1, 90, 135); // FR knee in
    moveLeg(3, 90, 135); // BR knee in
    vTaskDelay(pdMS_TO_TICKS(400));
  }
  // Return to stand
  poseStand();
}

// ========================= ADVANCED GESTURES =========================

void posePushup() {
  Serial.println("[KINE] Pushups!");
  for(int i = 0; i < 3; i++) {
    if (getEmergencyStop()) return;
    // Front knees fold down (outward to 45), back stay up
    moveLeg(0, 90, 45);
    moveLeg(1, 90, 45);
    moveLeg(2, 90, 90);
    moveLeg(3, 90, 90);
    vTaskDelay(pdMS_TO_TICKS(600));
    
    if (getEmergencyStop()) return;
    // Push back up
    moveLeg(0, 90, 90);
    moveLeg(1, 90, 90);
    vTaskDelay(pdMS_TO_TICKS(600));
  }
  poseStand();
}

void poseWave() {
  Serial.println("[KINE] Waving!");
  // Lift FR leg high
  moveLeg(1, 45, 45);
  vTaskDelay(pdMS_TO_TICKS(300));
  for(int i = 0; i < 4; i++) {
    if (getEmergencyStop()) return;
    moveLeg(1, 30, 45); // Swing hip forward
    vTaskDelay(pdMS_TO_TICKS(200));
    moveLeg(1, 70, 45); // Swing hip backward
    vTaskDelay(pdMS_TO_TICKS(200));
  }
  poseStand();
}

void poseBow() {
  Serial.println("[KINE] Bowing");
  if (getEmergencyStop()) return;
  // Front knees completely fold, back legs extend backwards
  moveLeg(0, 90, 20);
  moveLeg(1, 90, 20);
  moveLeg(2, 130, 90);
  moveLeg(3, 130, 90);
  vTaskDelay(pdMS_TO_TICKS(2000));
  poseStand();
}

// ========================= TROT GAIT =========================
// Diagonal pairs move together for much smoother, faster walking.
// Pair 1: FL (0) & BR (3)
// Pair 2: FR (1) & BL (2)

// Reusable function to perform one half of a trot cycle
void trotCycle(int legA, int legB, int otherA, int otherB, int hipFwd, int hipBack, int delayMs) {
  if (getEmergencyStop()) return;
  
  // 1. Lift active diagonal pair
  moveLeg(legA, 90, 60);
  moveLeg(legB, 90, 60);
  vTaskDelay(pdMS_TO_TICKS(delayMs));
  
  // 2. Swing active pair forward, push inactive pair backward
  moveLeg(legA, hipFwd, 60);
  moveLeg(legB, hipFwd, 60);
  moveLeg(otherA, hipBack, 90);
  moveLeg(otherB, hipBack, 90);
  vTaskDelay(pdMS_TO_TICKS(delayMs));
  
  // 3. Plant active pair
  moveLeg(legA, hipFwd, 90);
  moveLeg(legB, hipFwd, 90);
  vTaskDelay(pdMS_TO_TICKS(delayMs));
}

void walkForward(float speed) {
  int delayMs = (int)(150 / speed);
  for (int step = 0; step < 2; step++) {
    trotCycle(0, 3, 1, 2, 110, 70, delayMs); // Pair 1 fwd, Pair 2 back
    trotCycle(1, 2, 0, 3, 110, 70, delayMs); // Pair 2 fwd, Pair 1 back
  }
  poseStand();
}

void walkBackward(float speed) {
  int delayMs = (int)(150 / speed);
  for (int step = 0; step < 2; step++) {
    trotCycle(0, 3, 1, 2, 70, 110, delayMs); // Reversed hip logic
    trotCycle(1, 2, 0, 3, 70, 110, delayMs);
  }
  poseStand();
}

void turnLeft(float speed) {
  int delayMs = (int)(150 / speed);
  for (int step = 0; step < 2; step++) {
    // Left legs (0,2) move backward (70), Right legs (1,3) move forward (110)
    // Pair 1 (FL, BR) -> FL backward (70), BR forward (110)
    if (getEmergencyStop()) return;
    moveLeg(0, 90, 60); moveLeg(3, 90, 60);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(0, 70, 60); moveLeg(3, 110, 60);
    moveLeg(1, 70, 90); moveLeg(2, 110, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(0, 70, 90); moveLeg(3, 110, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));

    // Pair 2 (FR, BL) -> FR forward (110), BL backward (70)
    if (getEmergencyStop()) return;
    moveLeg(1, 90, 60); moveLeg(2, 90, 60);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(1, 110, 60); moveLeg(2, 70, 60);
    moveLeg(0, 110, 90); moveLeg(3, 70, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(1, 110, 90); moveLeg(2, 70, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
  }
  poseStand();
}

void turnRight(float speed) {
  int delayMs = (int)(150 / speed);
  for (int step = 0; step < 2; step++) {
    // Right legs move backward, Left legs move forward
    if (getEmergencyStop()) return;
    moveLeg(0, 90, 60); moveLeg(3, 90, 60);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(0, 110, 60); moveLeg(3, 70, 60);
    moveLeg(1, 110, 90); moveLeg(2, 70, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(0, 110, 90); moveLeg(3, 70, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));

    if (getEmergencyStop()) return;
    moveLeg(1, 90, 60); moveLeg(2, 90, 60);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(1, 70, 60); moveLeg(2, 110, 60);
    moveLeg(0, 70, 90); moveLeg(3, 110, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
    moveLeg(1, 70, 90); moveLeg(2, 110, 90);
    vTaskDelay(pdMS_TO_TICKS(delayMs));
  }
  poseStand();
}

// Master pose executor — called by Task_Kinematics
void executePose(const char* pose, float speed) {
  Serial.printf("[KINE] Executing: %s (speed=%.1f)\n", pose, speed);

  if      (strcmp(pose, "stand")         == 0) poseStand();
  else if (strcmp(pose, "sit")           == 0) poseSit();
  else if (strcmp(pose, "rest")          == 0) poseRest();
  else if (strcmp(pose, "raise_leg")     == 0) poseRaiseLeg();
  else if (strcmp(pose, "dance")         == 0) poseDance();
  else if (strcmp(pose, "pushup")        == 0) posePushup();
  else if (strcmp(pose, "wave")          == 0) poseWave();
  else if (strcmp(pose, "bow")           == 0) poseBow();
  else if (strcmp(pose, "walk_forward")  == 0) walkForward(speed);
  else if (strcmp(pose, "walk_backward") == 0) walkBackward(speed);
  else if (strcmp(pose, "turn_left")     == 0) turnLeft(speed);
  else if (strcmp(pose, "turn_right")    == 0) turnRight(speed);
  else {
    Serial.printf("[KINE] Unknown pose: '%s' — defaulting to stand\n", pose);
    poseStand();
  }
}

// =====================================================================
//  SECTION 3: RTOS TASKS
// =====================================================================

// ----- CORE 1: TASK_SENSORS (Priority 5 — Highest on Core 1) -----
// Cliff sensors raise a hardware interrupt that wakes this task immediately;
// the VL53L0X distance sensor is polled at 50Hz. On danger it sets the
// emergencyStop flag, freezes servos, and logs the edge-to-stop latency.
void Task_Sensors(void *pvParameters) {
  Serial.println("[TASK] Sensors started on Core 1");

  for (;;) {
    // --- Read IR cliff sensors ---
    // With PULLDOWN, HIGH means cliff detected (sensor sees nothing below)
    bool cliffL = digitalRead(IR_LEFT_PIN);
    bool cliffR = digitalRead(IR_RIGHT_PIN);
    lastCliffL = cliffL;
    lastCliffR = cliffR;

    // --- Read VL53L0X time-of-flight distance ---
    int distanceMM = 9999;  // Default: far away (safe)
    if (hasToF) {
      VL53L0X_RangingMeasurementData_t measure;
      lox.rangingTest(&measure, false);
      // RangeStatus == 4 means "out of range" (nothing detected = safe)
      if (measure.RangeStatus != 4) {
        distanceMM = measure.RangeMilliMeter;
      }
    }
    lastToFmm = distanceMM;

    // --- Evaluate danger ---
    bool danger = false;
    if (cliffL || cliffR) {
      danger = true;  // Cliff edge detected!
    }
    if (distanceMM < OBSTACLE_THRESHOLD_MM) {
      danger = true;  // Wall/obstacle too close!
    }

    // --- Set or clear emergency stop ---
    if (danger && !getEmergencyStop()) {
      setEmergencyStop(true);
      // Move servos to neutral (hold position, don't cut torque)
      neutralAllServos();
      uint32_t edge = cliffEdgeMicros;
      if ((cliffL || cliffR) && edge != 0) {
        Serial.printf("[REFLEX] EMERGENCY STOP (cliff) in %lu us from sensor edge\n",
                      (unsigned long)(micros() - edge));
      } else {
        Serial.println("[REFLEX] EMERGENCY STOP (obstacle)");
      }
      cliffEdgeMicros = 0;
    } else if (!danger && getEmergencyStop()) {
      setEmergencyStop(false);
      Serial.println("[REFLEX] ✅ All clear — Resuming operations");
    }

    // Sleep until the next 50Hz tick, or wake instantly on a cliff interrupt
    ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(20));
  }
}

// ----- CORE 1: TASK_KINEMATICS (Priority 4) -----
// Reads commands from the actionQueue and executes physical poses/gaits.
void Task_Kinematics(void *pvParameters) {
  Serial.println("[TASK] Kinematics started on Core 1");
  RobotCommand cmd;

  for (;;) {
    // Block until a command arrives in the queue
    if (xQueueReceive(actionQueue, &cmd, portMAX_DELAY) == pdPASS) {
      if (!getEmergencyStop()) {
        executePose(cmd.action, cmd.speed);
      } else {
        Serial.printf("[KINE] Blocked '%s' — E-Stop active\n", cmd.action);
      }
    }
  }
}

// ----- CORE 0: TASK_AUDIOOUT (Priority 5 — Highest on Core 0) -----
// DMA consumer loop: reads PCM audio from stream buffer and writes to I2S amplifier.
// Clears I2S DMA hardware buffer when audio finishes to prevent repeating last word.
void Task_AudioOut(void *pvParameters) {
  Serial.println("[TASK] AudioOut started on Core 0");
  uint8_t outBuf[512];
  size_t bytesRead, bytesWritten;
  bool isPlaying = false;

  for (;;) {
    // Wait up to 50ms for audio data
    bytesRead = xStreamBufferReceive(audioBuffer, outBuf, sizeof(outBuf), pdMS_TO_TICKS(50));
    if (bytesRead > 0) {
      isPlaying = true;
      i2s_write(I2S_PORT, outBuf, bytesRead, &bytesWritten, portMAX_DELAY);
    } else {
      // Audio stream finished — flush hardware DMA buffer to stop last-word stutter loop
      if (isPlaying) {
        isPlaying = false;
        i2s_zero_dma_buffer(I2S_PORT);
      }
    }
  }
}

// ----- WebSocket message callback -----
// Called whenever the client sends a message (text or binary)
void onMessageCallback(WebsocketsMessage msg) {
  if (msg.isText()) {
    // --- JSON command frame ---
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, msg.c_str());
    if (err) {
      Serial.printf("[WS] JSON parse error: %s\n", err.c_str());
      return;
    }

    RobotCommand cmd;
    strlcpy(cmd.action,  doc["action"]  | "stand", sizeof(cmd.action));
    strlcpy(cmd.emotion, doc["emotion"] | "happy", sizeof(cmd.emotion));
    // Update the shared display emotion for the OLED task
    strlcpy((char*)displayEmotion, cmd.emotion, sizeof(displayEmotion));
    cmd.speed = doc["speed"] | 1.0f;

    Serial.printf("[WS] Received: action=%s emotion=%s speed=%.1f\n",
                  cmd.action, cmd.emotion, cmd.speed);

    // Drop command into the queue for Core 1 to pick up
    if (xQueueSend(actionQueue, &cmd, 0) != pdPASS) {
      Serial.println("[WS] WARNING: Action queue full, command dropped!");
    }

  } else if (msg.isBinary()) {
    // --- Binary PCM audio frame ---
    size_t sent = xStreamBufferSend(audioBuffer, msg.c_str(), msg.length(), 0);
    if (sent < msg.length()) {
      Serial.println("[WS] WARNING: Audio buffer full, some audio dropped!");
    }
    // Signal the display task that audio is playing
    isSpeaking = true;
    lastAudioMs = millis();
  }
}

// ----- CORE 0: TASK_WEBSOCKET (Priority 4) -----
// Manages the WebSocket server: listens for connections, routes messages.
void Task_WebSocket(void *pvParameters) {
  Serial.println("[TASK] WebSocket started on Core 0");

  wsServer.listen(WS_PORT);
  Serial.printf("[WS] Server listening on port %d\n", WS_PORT);

  for (;;) {
    if (wsServer.poll()) {
      activeClient = wsServer.accept();
      activeClient.onMessage(onMessageCallback);
      clientConnected = true;
      Serial.println("[WS] ✅ Client Connected!");

      // Stay in this loop while the client is connected
      while (activeClient.available()) {
        activeClient.poll();
        vTaskDelay(1);  // Yield to prevent watchdog timeout
      }

      clientConnected = false;
      Serial.println("[WS] ❌ Client Disconnected.");
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

// ----- CORE 0: TASK_DISPLAY (Priority 2) -----
// Drives the OLED face animations synchronized with emotion/speech state.
void Task_Display(void *pvParameters) {
  Serial.println("[TASK] Display started on Core 0");
  
  // Idle blink state
  unsigned long nextBlinkMs = millis() + random(3000, 7000);
  bool isBlinking = false;
  unsigned long blinkStartMs = 0;
  const unsigned long BLINK_DURATION = 150; // ms eyes are closed
  
  // Talking mouth animation state
  bool mouthOpen = false;
  unsigned long lastMouthToggle = 0;
  const unsigned long MOUTH_INTERVAL = 180; // ms between open/close
  
  // Audio timeout: stop "speaking" if no audio data for 500ms
  const unsigned long AUDIO_TIMEOUT = 500;
  
  // Track current displayed frame to avoid unnecessary redraws
  const unsigned char* lastDisplayedBitmap = nullptr;
  
  for (;;) {
    if (!hasOLED) { vTaskDelay(pdMS_TO_TICKS(1000)); continue; }
    
    unsigned long now = millis();
    
    // Auto-detect when speaking stops (no new audio data for AUDIO_TIMEOUT ms)
    if (isSpeaking && (now - lastAudioMs > AUDIO_TIMEOUT)) {
      isSpeaking = false;
    }
    
    // Find the face bitmaps for the current emotion
    const unsigned char* staticFace = epd_bitmap_idle;
    const unsigned char* talkFace = epd_bitmap_idle;
    char emo[16];
    strlcpy(emo, (const char*)displayEmotion, sizeof(emo));
    
    for (int i = 0; i < NUM_EMOTION_FACES; i++) {
      if (strcasecmp(emo, emotionFaces[i].name) == 0) {
        if (emotionFaces[i].staticFace) staticFace = emotionFaces[i].staticFace;
        if (emotionFaces[i].talkingFace) talkFace = emotionFaces[i].talkingFace;
        break;
      }
    }
    
    const unsigned char* targetBitmap = nullptr;
    
    if (isSpeaking) {
      // TALKING MODE: alternate between static and talk faces for mouth animation
      if (now - lastMouthToggle > MOUTH_INTERVAL) {
        mouthOpen = !mouthOpen;
        lastMouthToggle = now;
      }
      targetBitmap = mouthOpen ? talkFace : staticFace;
      // Reset blink timer while talking
      nextBlinkMs = now + random(2000, 5000);
    } else {
      // IDLE/EMOTION MODE: show the emotion's static face with periodic blinks
      targetBitmap = staticFace;
      
      // Handle blinking
      if (isBlinking) {
        if (now - blinkStartMs > BLINK_DURATION) {
          isBlinking = false;
          nextBlinkMs = now + random(3000, 7000);
        } else {
          targetBitmap = epd_bitmap_idle_blink;
        }
      } else if (now >= nextBlinkMs) {
        isBlinking = true;
        blinkStartMs = now;
        targetBitmap = epd_bitmap_idle_blink;
      }
    }
    
    // Only redraw if the bitmap changed
    if (targetBitmap != nullptr && targetBitmap != lastDisplayedBitmap) {
      oled.clearDisplay();
      oled.drawBitmap(0, 0, targetBitmap, 128, 64, SH110X_WHITE);
      oled.display();
      lastDisplayedBitmap = targetBitmap;
    }
    
    // Run at ~30 FPS
    vTaskDelay(pdMS_TO_TICKS(33));
  }
}

// ----- CORE 0: TASK_HEARTBEAT (Priority 1 — Low) -----
// Prints system status every 10 seconds for debugging.
void Task_Heartbeat(void *pvParameters) {
  Serial.println("[TASK] Heartbeat started on Core 0");

  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(HEARTBEAT_INTERVAL));

    unsigned long uptime = (millis() - bootTime) / 1000;
    bool eStop = getEmergencyStop();
    UBaseType_t queueUsed = uxQueueMessagesWaiting(actionQueue);

    Serial.printf("[HB] Up:%lus | WiFi:%s | Client:%s | Cliff:L=%d R=%d | ToF:%dmm | E-Stop:%s | Queue:%d/%d\n",
      uptime,
      (WiFi.status() == WL_CONNECTED) ? "OK" : "AP",
      clientConnected ? "YES" : "NO",
      (int)lastCliffL, (int)lastCliffR,
      (int)lastToFmm,
      eStop ? "YES" : "NO",
      (int)queueUsed, ACTION_QUEUE_SIZE
    );
  }
}

// =====================================================================
//  SECTION 4: SETUP (runs once on boot)
// =====================================================================
void setup() {
  // Disable ESP32 Brownout Detector (prevents chip resets during heavy servo current spikes)
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

  // ---------- 1. Serial ----------
  Serial.begin(115200);
  delay(3000);  // Wait for UART to stabilize (especially on USB-CDC boards)
  bootTime = millis();

  Serial.println();
  Serial.println("========================================");
  Serial.println("  PROJECT RIVA - RTOS Firmware v2.1");
  Serial.println("  Dual Core FreeRTOS | ESP32 / ESP32-S3");
  Serial.println("========================================");

  // ---------- 2. I2C Bus ----------
  Serial.print("[BOOT] Initializing I2C bus... ");
  Wire.end();
  Wire.setPins(SDA_PIN, SCL_PIN); // This is what made it work for PCA!
  Wire.begin();                   
  Wire.setClock(100000);          // 100kHz Standard Mode
  delay(100);
  Serial.println("OK");

  // ---------- 3. PCA9685 Servo Driver ----------
  Serial.print("[BOOT] PCA9685 Servo Driver... ");
  pwm.begin();
  delay(50);
  // Check if the PCA9685 responds on I2C
  Wire.beginTransmission(0x40);
  if (Wire.endTransmission() == 0) {
    pwm.setPWMFreq(SERVO_FREQ);
    hasPWM = true;
    Serial.println("OK (0x40)");
  } else {
    Serial.println("FAIL (not found at 0x40)");
  }

  // ---------- 4. MPU6050 IMU (DISABLED FOR NOW) ----------
  hasMPU = false;
  // Serial.print("[BOOT] MPU6050 IMU... ");
  // ... disabled to isolate PCA9685

  // ---------- 5. VL53L0X ToF ----------
  hasToF = false;
  if (ENABLE_TOF) {
    Serial.print("[BOOT] VL53L0X ToF... ");
    hasToF = lox.begin();
    Serial.println(hasToF ? "OK (0x29)" : "not found, distance reflex off");
  }

  // ---------- 6. IR Cliff Sensors ----------
  Serial.printf("[BOOT] IR cliff sensors (GPIO%d, GPIO%d)... ", IR_LEFT_PIN, IR_RIGHT_PIN);
  pinMode(IR_LEFT_PIN,  INPUT_PULLDOWN);
  pinMode(IR_RIGHT_PIN, INPUT_PULLDOWN);
  attachInterrupt(digitalPinToInterrupt(IR_LEFT_PIN),  onCliffEdge, RISING);
  attachInterrupt(digitalPinToInterrupt(IR_RIGHT_PIN), onCliffEdge, RISING);
  Serial.println("OK (PULLDOWN, interrupt on rising edge)");

  // ---------- 7. I2S Audio ----------
  Serial.print("[BOOT] I2S Audio (16kHz Mono)... ");
  i2s_config_t i2s_config = {
    .mode                 = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX),
    .sample_rate          = 16000,
    .bits_per_sample      = I2S_BITS_PER_SAMPLE_16BIT,
    .channel_format       = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags     = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count        = 8,
    .dma_buf_len          = 512,
    .use_apll             = false
  };
  i2s_pin_config_t pin_config = {
    .bck_io_num   = SPK_BCLK,
    .ws_io_num    = SPK_LRC,
    .data_out_num = SPK_DOUT,
    .data_in_num  = I2S_PIN_NO_CHANGE
  };
  esp_err_t i2sErr = i2s_driver_install(I2S_PORT, &i2s_config, 0, NULL);
  if (i2sErr == ESP_OK) {
    i2s_set_pin(I2S_PORT, &pin_config);
    Serial.println("OK");
  } else {
    Serial.printf("FAIL (err=%d)\n", i2sErr);
  }

  // ---------- 8. WiFi Connection ----------
  Serial.printf("[BOOT] Connecting to WiFi '%s'...\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long wifiStart = millis();
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
    if (millis() - wifiStart > WIFI_TIMEOUT_MS) {
      // WiFi failed — start Access Point mode as fallback
      Serial.println();
      Serial.println("[BOOT] WiFi TIMEOUT - Starting AP Mode");
      WiFi.disconnect();
      WiFi.mode(WIFI_AP);
      WiFi.softAP(AP_SSID, AP_PASSWORD);
      Serial.printf("[BOOT] AP SSID: %s | IP: %s\n",
                    AP_SSID, WiFi.softAPIP().toString().c_str());
      break;
    }
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\n[BOOT] WiFi Connected! IP: %s\n",
                  WiFi.localIP().toString().c_str());
  }

  // ---------- 9. FreeRTOS IPC ----------
  Serial.print("[BOOT] Creating FreeRTOS IPC... ");
  actionQueue = xQueueCreate(ACTION_QUEUE_SIZE, sizeof(RobotCommand));
  audioBuffer = xStreamBufferCreate(AUDIO_BUFFER_SIZE, AUDIO_TRIGGER_BYTES);
  eStopMutex  = xSemaphoreCreateMutex();

  if (actionQueue && audioBuffer && eStopMutex) {
    Serial.println("OK");
  } else {
    Serial.println("FAIL (memory allocation error!)");
  }

  // ---------- 9b. Initialize OLED Display ----------
  Serial.print("[BOOT] OLED Display (SPI SH1106)... ");
#if OLED_USE_I2C
  if (oled.begin(0x3C, true)) {
#else
  SPI.begin(OLED_SCK, -1, OLED_MOSI, OLED_CS);
  if (oled.begin(0, true)) {
#endif
    hasOLED = true;
    oled.clearDisplay();
    oled.setTextSize(1);
    oled.setTextColor(SH110X_WHITE);
    oled.setCursor(30, 25);
    oled.println("RIVA v2.0");
    oled.setCursor(25, 40);
    oled.println("Booting...");
    oled.display();
    Serial.println("OK");
  } else {
    Serial.println("FAIL (not detected)");
  }

  // ---------- 10. Initial Pose ----------
  if (hasPWM) {
    Serial.print("[BOOT] Setting initial pose (stand)... ");
    poseStand();
    Serial.println("OK");
  }

  // ---------- 11. Launch RTOS Tasks ----------
  Serial.println("[BOOT] FreeRTOS Tasks:");

  // Core 0: Network & Audio
  xTaskCreatePinnedToCore(Task_WebSocket, "WebSocket", 8192, NULL, 4, NULL, 0);
  Serial.println("  Core 0: Task_WebSocket (Pri 4) ... STARTED");

  xTaskCreatePinnedToCore(Task_AudioOut,  "AudioOut",  4096, NULL, 5, NULL, 0);
  Serial.println("  Core 0: Task_AudioOut  (Pri 5) ... STARTED");

  xTaskCreatePinnedToCore(Task_Heartbeat, "Heartbeat", 2048, NULL, 1, NULL, 0);
  Serial.println("  Core 0: Task_Heartbeat (Pri 1) ... STARTED");

  xTaskCreatePinnedToCore(Task_Display,  "Display",  4096, NULL, 2, NULL, 0);
  Serial.println("  Core 0: Task_Display   (Pri 2) ... STARTED");

  // Core 1: Kinematics & Reflexes
  xTaskCreatePinnedToCore(Task_Sensors,    "Sensors",    4096, NULL, 5, &sensorTaskHandle, 1);
  Serial.println("  Core 1: Task_Sensors   (Pri 5) ... STARTED");

  xTaskCreatePinnedToCore(Task_Kinematics, "Kinematics", 4096, NULL, 4, NULL, 1);
  Serial.println("  Core 1: Task_Kinematics(Pri 4) ... STARTED");

  Serial.println("[BOOT] System Ready. Waiting for client...");
  Serial.println("========================================");

  // Delete the default Arduino loop() task to free resources
  // All work is now handled by FreeRTOS tasks
  vTaskDelete(NULL);
}

// Arduino requires loop() to exist, but it will never run
// because we deleted its task in setup()
void loop() {
  // This never executes
}
