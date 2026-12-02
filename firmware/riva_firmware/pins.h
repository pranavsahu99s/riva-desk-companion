// Pin map for RIVA, selected automatically by the target chip.
// Verify against your wiring before flashing.
#pragma once

#if CONFIG_IDF_TARGET_ESP32S3
// ---- ESP32-S3-WROOM-1-N16R8 (final build) ----
// GPIO 26-37 are used by the octal flash/PSRAM on N16R8 modules.
#define SDA_PIN       8     // shared I2C: PCA9685, VL53L0X, MPU-6050, OLED
#define SCL_PIN       9
#define IR_LEFT_PIN   1     // TCRT5000 cliff sensors, HIGH = cliff
#define IR_RIGHT_PIN  2
#define I2S_PORT      I2S_NUM_0
#define SPK_BCLK      15    // MAX98357A
#define SPK_LRC       16
#define SPK_DOUT      17
#define OLED_USE_I2C  1     // SH1106 on the I2C bus (0x3C)

#else
// ---- Classic ESP32 DevKit (prototype build) ----
#define SDA_PIN       21
#define SCL_PIN       22
#define IR_LEFT_PIN   32
#define IR_RIGHT_PIN  33
#define I2S_PORT      I2S_NUM_0
#define SPK_BCLK      26
#define SPK_LRC       25
#define SPK_DOUT      27
#define OLED_USE_I2C  0     // SH1106 on SPI
#define OLED_MOSI     23
#define OLED_SCK      18
#define OLED_DC       2
#define OLED_CS       5
#define OLED_RST      4
#endif
