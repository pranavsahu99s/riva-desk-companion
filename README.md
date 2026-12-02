<div align="center">

# 🤖 RIVA: Autonomous AI Desk Companion

### An 8-DOF quadruped robot that walks your desk, talks back, and stops itself at the edge

**ESP32-S3 · FreeRTOS · C++ · React Native (Expo) · Gemini · ElevenLabs · WebSocket**

![ESP32-S3](https://img.shields.io/badge/ESP32--S3-dual_core-E7352C?logo=espressif&logoColor=white)
![FreeRTOS](https://img.shields.io/badge/FreeRTOS-6_tasks-2E8B57)
![C++](https://img.shields.io/badge/C++-Arduino--ESP32-00599C?logo=cplusplus&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-Expo_57-61DAFB?logo=react&logoColor=black)
![Gemini](https://img.shields.io/badge/Gemini-3.5_Flash_Lite-8E75B2?logo=googlegemini&logoColor=white)
![ElevenLabs](https://img.shields.io/badge/ElevenLabs-TTS-000000)

🥉 **3rd of 15+ projects in its division, Amity Innovation Day** · RAIoT Labs, Amity University Rajasthan

<img src="docs/media/riva.jpg" width="620" alt="RIVA concept render"/>

<sub>Concept render of RIVA's design. Hardware photos and a demo video are coming.</sub>

</div>

---

## 🎯 What RIVA is

Smart speakers are static and forgettable. RIVA is a desk companion with a body: you talk to it hands-free, and it answers in its own voice while moving to match what it says. It waves hello, sits when you're stressed, or walks over when called. It roams the desk on its own and stops itself before it walks off the edge.

| | |
|---|---|
| 🗣️ **Hands-free conversation** | Voice-activity detection: no push-to-talk, no wake button |
| 🧠 **One-call understanding** | Your recorded speech goes straight to Gemini as audio; it transcribes, decides what to say and how to move in **one request** |
| 🎭 **Persona + body language** | A prompt-engineered persona returns strict JSON: words, 1–3 physical actions and an emotion for the OLED face |
| 🔊 **Voice from the robot** | ElevenLabs speech is streamed as raw 16 kHz PCM over WebSocket and played on the robot's own speaker through I2S |
| 🦿 **12 gestures and gaits** | stand, sit, walk forward/back, turn, wave, bow, pushup, raise leg, dance, rest |
| 🛑 **Desk-edge reflex** | Cliff sensors fire a hardware interrupt that freezes every servo, independent of the AI |

---

## 🏗️ Architecture: a split brain

The heavy thinking runs in the companion app (**the Cortex**). Everything time-critical runs on the robot (**the Spinal Cord**), so a slow network or a slow model can never delay a safety reflex.

```mermaid
flowchart LR
    subgraph Cortex["📱 Cortex: companion app (React Native / Expo)"]
        MIC["🎙️ Mic + VAD<br/>Web Audio analyser"]
        ENC["16 kHz mono WAV<br/>encoder"]
        BRAIN["🧠 Gemini 3.5 Flash Lite<br/>persona prompt → JSON"]
        TTS["🔊 ElevenLabs TTS<br/>PCM 16 kHz"]
        UI["Dashboard: status, VU meter,<br/>voices, quick actions, logs"]
    end

    subgraph Spine["🦾 Spinal Cord: ESP32-S3 firmware (FreeRTOS)"]
        WSS["WebSocket server :81"]
        Q[["actionQueue"]]
        AB[["audio stream buffer"]]
        KIN["Kinematics<br/>gaits + poses"]
        AUD["I2S audio out"]
        SEN["Reflexes<br/>cliff IRQ + ToF"]
        FACE["OLED face"]
    end

    MIC --> ENC --> BRAIN
    BRAIN -- "speech text" --> TTS
    BRAIN -- "actions + emotion (JSON)" --> WSS
    TTS -- "binary PCM frames" --> WSS
    WSS --> Q --> KIN --> SERVO["8× MG90S servos<br/>via PCA9685"]
    WSS --> AB --> AUD --> SPK["MAX98357A + speaker"]
    SEN -- "emergency stop" --> KIN
    WSS --> FACE
```

### One conversational turn

```mermaid
sequenceDiagram
    participant U as You
    participant A as App (Cortex)
    participant G as Gemini
    participant E as ElevenLabs
    participant R as ESP32-S3 (Spinal Cord)

    U->>A: "Hey Riva, walk over here"
    A->>A: VAD: speech starts, then ~1 s of silence ends it
    A->>A: downsample to 16 kHz mono, encode WAV
    A->>G: audio + persona prompt + local time
    G-->>A: {"heard", "speech", "actions": ["walk_forward"], "emotion": "happy"}
    A->>R: WS JSON {action: "walk_forward", emotion: "happy"}
    A->>E: speech text
    E-->>A: PCM 16 kHz
    A->>R: WS binary PCM frames (512 B)
    R->>R: Core 0 plays audio over I2S while Core 1 walks
    Note over A,R: mic locked while RIVA speaks or moves,<br/>+600 ms cooldown so servo noise isn't heard as speech
```

---

## 🦾 Firmware: dual-core FreeRTOS

Six tasks pinned across the ESP32-S3's two cores. Network and audio never share a core with motion and safety.

```mermaid
flowchart TB
    subgraph C0["Core 0: network + sound"]
        T1["Task_AudioOut · pri 5<br/>stream buffer → I2S DMA"]
        T2["Task_WebSocket · pri 4<br/>JSON → actionQueue<br/>PCM → audio buffer"]
        T3["Task_Display · pri 2<br/>OLED eyes + blinking"]
        T4["Task_Heartbeat · pri 1<br/>telemetry every 10 s"]
    end
    subgraph C1["Core 1: motion + safety"]
        T5["Task_Sensors · pri 5<br/>cliff IRQ + 50 Hz ToF"]
        T6["Task_Kinematics · pri 4<br/>trot gait, poses"]
    end
    IRQ(["⚡ TCRT5000 cliff edge<br/>GPIO interrupt"]) -- "vTaskNotifyGiveFromISR" --> T5
    T5 -- "emergencyStop (mutex)" --> T6
```

**How the desk-edge reflex works**
1. A TCRT5000 sensor sees the edge, and its GPIO raises an interrupt.
2. The interrupt handler timestamps the edge and **wakes `Task_Sensors` immediately**. It doesn't wait for the next 20 ms poll, and it is the highest-priority task on Core 1.
3. The task sets the mutex-protected `emergencyStop` flag and drives all 8 servos to a neutral hold.
4. Every servo command checks the flag, so a gait already in progress freezes mid-step.
5. The stop latency (edge → servos held) is printed over serial in microseconds:

```
[REFLEX] EMERGENCY STOP (cliff) in <N> us from sensor edge
```

The VL53L0X distance sensor is polled at 50 Hz and triggers the same stop when an obstacle comes within 100 mm.

**Other firmware details**
- **Diagonal trot gait:** front-left + back-right move together, then front-right + back-left, for smoother and faster walking.
- **Mirrored servo mounting** is handled with per-leg direction multipliers, so gait code is written once for all four legs.
- **Brownout-safe:** the brownout detector is disabled because 8 servos starting together cause current spikes, and the power design uses isolated servo and logic rails.
- **Graceful degradation:** every peripheral is probed at boot, so missing hardware disables its feature instead of crashing.
- **Offline fallback:** if WiFi fails, RIVA starts its own access point so the app can still connect.

---

## 🔌 Hardware

| Part | Role |
|---|---|
| ESP32-S3-WROOM-1-N16R8 | Dual-core MCU, 16 MB flash, 8 MB PSRAM |
| PCA9685 + 8× MG90S | 16-channel PWM driver, 2 DOF per leg (hip + knee) |
| 2× TCRT5000 | Downward IR cliff sensors (interrupt-driven) |
| VL53L0X | Time-of-flight distance sensor (obstacles) |
| SH1106 1.3" OLED | Animated eyes and expressions |
| MAX98357A + 3 W speaker | I2S class-D amplifier for the robot's voice |
| 2× 18650 (2S) + BMS | Battery, split into a 5.2 V servo rail and a clean 5 V logic rail |

Pin maps for the ESP32-S3 build and the classic ESP32 prototype are in [`firmware/riva_firmware/pins.h`](firmware/riva_firmware/pins.h). The right map is selected automatically for the target chip.

---

## 🚀 Getting started

### Firmware

```bash
cd firmware/riva_firmware
cp secrets.example.h secrets.h        # add your WiFi credentials

arduino-cli lib install "Adafruit PWM Servo Driver Library" "Adafruit SH110X" \
  "Adafruit VL53L0X" "Adafruit MPU6050" ArduinoJson ArduinoWebsockets
arduino-cli compile --fqbn esp32:esp32:esp32s3 .
arduino-cli upload  --fqbn esp32:esp32:esp32s3 -p /dev/ttyACM0 .
```

Open the serial monitor at 115200 baud to see the boot report, the robot's IP address and live telemetry.

### Companion app

```bash
cd app
npm install
npm run web          # or: npm run android / npm run ios
```

In the app's Settings, enter the robot's IP address (shown in the serial log, or `192.168.4.1` in access-point mode), a Gemini API key and an ElevenLabs API key. Keys stay in the app's local storage and are never committed.

---

## 🗂️ Repository layout

```
├── firmware/riva_firmware/
│   ├── riva_firmware.ino     # FreeRTOS tasks, gaits, reflexes, audio, WebSocket server
│   ├── pins.h                # ESP32-S3 / classic ESP32 pin maps
│   ├── secrets.example.h     # WiFi + AP credentials template
│   └── face-bitmaps.h        # OLED eye bitmaps (from Sesame, Apache-2.0)
└── app/
    └── App.js                # Expo app: VAD, Gemini, ElevenLabs, PCM streaming, dashboard
```

---

## 🛣️ Roadmap

- [ ] Local-LLM mode on a paired Raspberry Pi (offline conversation)
- [ ] Re-enable the MPU-6050 IMU for tilt-aware balance
- [ ] Measure and publish reflex latency across 100 edge tests
- [ ] Demo video

---

## 🙏 Credits

- **[Pranav Sahu](https://github.com/pranavsahu99s)**: companion app, AI pipeline and firmware.
- **[Ayush Kumar](https://github.com/ayush-kr-18)**: co-builder.
- Built at **RAIoT Labs, Amity University Rajasthan**.
- RIVA builds on the open-source **[Sesame robot](https://github.com/dorianborian/sesame-robot)** by dorianborian (Apache-2.0), which was the starting reference; the OLED face bitmaps come from that project. RIVA's FreeRTOS firmware architecture, interrupt-driven reflexes, voice pipeline, AI persona and companion app were written for this project.
