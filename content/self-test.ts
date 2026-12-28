import type { Snippet } from "@/lib/types";
import { PINS } from "./pins";

const U = PINS.sonar;
const M = PINS.motors;
const SC = PINS.servoCar.signal;

/**
 * The car self-test. Not part of any week: it lives on the Wiring tab, and
 * it is the check for every built or rebuilt car.
 *
 * It tests the distance sensor on its own (no input needed), then runs each
 * motor side alone so a wrong wheel points at one side's wires. The Uno has
 * no way to feel a wheel turn, so the motor part says what should happen and
 * the person watching compares.
 *
 * Long text goes through F() so it stays in flash: the Uno has 2 KB of RAM.
 */
export const selfTest: Omit<Snippet, "week"> = {
  id: "car-self-test",
  title: "Check the Car",
  pins: `servo ${SC} · Trig ${U.trig} · Echo ${U.echo} · ENA ${M.ena} · IN1 ${M.in1} · IN2 ${M.in2} · IN3 ${M.in3} · IN4 ${M.in4} · ENB ${M.enb}`,
  code: `/* ============================================================
   THE ROBOT CAR  —  CHECK THE CAR

   Checks the servo, the distance sensor and both motor sides,
   and tells you in words what it found. Nothing to type in here.

   BEFORE YOU UPLOAD:

     1. PUT THE CAR ON BLOCKS so the wheels spin in the air.
        A book under each end works.
     2. Point the distance sensor at a wall or a book about
        30 cm away.

   Then upload, open the Serial Monitor (Tools > Serial
   Monitor, set to 9600) and read along.

   Press RESET to run it again.

   ============================================================ */

#include <Servo.h>
Servo myServo;

const int servoPin = ${SC};
const int trigPin = ${U.trig};
const int echoPin = ${U.echo};

const int ena = ${M.ena};   // IN1/IN2 side, speed
const int in1 = ${M.in1};   // IN1/IN2 side
const int in2 = ${M.in2};   // IN1/IN2 side
const int in3 = ${M.in3};   // IN3/IN4 side
const int in4 = ${M.in4};   // IN3/IN4 side
const int enb = ${M.enb};   // IN3/IN4 side, speed

const int FAST    = 255;
const int SLOW    = 150;
const int STEP_MS = 2000;    // how long each motor step runs

const int READINGS = 10;     // how many times the sensor is checked

// What one listen can come back with, besides a time.
const long NO_ANSWER = -1;   // the sensor never started an echo
const long NO_ECHO   = -2;   // it listened, but heard nothing back

// What the sensor check found.
const int SENSOR_OK          = 0;
const int SENSOR_STUCK       = 1;
const int SENSOR_NOT_ANSWERING = 2;
const int SENSOR_HEARS_NOTHING = 3;
const int SENSOR_WOBBLY      = 4;

int sensorResult = SENSOR_OK;
int sensorCm     = 0;        // the middle reading, when there is one
int lowestCm     = 0;
int highestCm    = 0;
int heardCount   = 0;


void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  pinMode(ena, OUTPUT);
  pinMode(in1, OUTPUT);
  pinMode(in2, OUTPUT);
  pinMode(in3, OUTPUT);
  pinMode(in4, OUTPUT);
  pinMode(enb, OUTPUT);
  stopCar();

  Serial.begin(9600);
  Serial.println();
  Serial.println(F("=================================="));
  Serial.println(F(" CHECK THE CAR"));
  Serial.println(F("=================================="));
  Serial.println(F("If this title shows up again while the wheels"));
  Serial.println(F("are spinning, the Arduino restarted by itself."));
  Serial.println(F("That usually means the batteries are low."));
  Serial.println();

  checkServo();
  checkSensor();
  checkMotors();
  printResults();
}


void loop() {
  // nothing here - the check runs one time, in setup()
}


// ---------- the servo ----------

//  Turns the sensor to straight ahead, then lets the servo go
//  quiet so it can't throw off the sensor check.
void checkServo() {
  Serial.println(F("SERVO"));
  myServo.attach(servoPin);
  myServo.write(90);
  delay(800);
  myServo.detach();
  digitalWrite(servoPin, LOW);

  Serial.println(F("  It just turned the sensor to straight ahead."));
  Serial.println(F("  Is the sensor pointing straight forward now?"));
  Serial.println(F("    Didn't move at all: check its 3 wires, signal to"));
  Serial.println(F("    pin ${SC}, red to 5V, brown to GND."));
  Serial.println(F("    Points a bit to one side: loosen the screw on the"));
  Serial.println(F("    servo arm and straighten the sensor."));
  Serial.println();
}


// ---------- the distance sensor ----------

void checkSensor() {
  Serial.println(F("DISTANCE SENSOR"));

  if (echoStuckOn()) {
    sensorResult = SENSOR_STUCK;
    printSensorResult();
    Serial.println();
    return;
  }

  int distances[READINGS];
  int answered = 0;
  heardCount = 0;

  for (int i = 0; i < READINGS; i++) {
    long echo = listenOnce();

    Serial.print(F("  look "));
    Serial.print(i + 1);
    Serial.print(F(": "));

    if (echo == NO_ANSWER) {
      Serial.println(F("no answer"));
    } else if (echo == NO_ECHO) {
      answered++;
      Serial.println(F("heard nothing"));
    } else {
      answered++;
      int cm = echo * 0.0343 / 2;
      distances[heardCount] = cm;
      heardCount++;
      Serial.print(cm);
      Serial.println(F(" cm"));
    }

    delay(60);   // let the last chirp die away
  }

  if (answered == 0) {
    sensorResult = SENSOR_NOT_ANSWERING;
  } else if (heardCount == 0) {
    sensorResult = SENSOR_HEARS_NOTHING;
  } else {
    sortSmallestFirst(distances, heardCount);
    lowestCm  = distances[0];
    highestCm = distances[heardCount - 1];
    sensorCm  = distances[heardCount / 2];

    // Pointed at something that is not moving, every look should
    // hear it, and the numbers should agree to within a few cm.
    if (heardCount < READINGS - 2 || highestCm - lowestCm > 5) {
      sensorResult = SENSOR_WOBBLY;
    } else {
      sensorResult = SENSOR_OK;
    }
  }

  printSensorResult();
  Serial.println();
}

//  Echo should sit OFF until the sensor is asked to chirp.
//  If it stays ON for a whole tenth of a second, something is wrong.
bool echoStuckOn() {
  for (int i = 0; i < 100; i++) {
    if (digitalRead(echoPin) == LOW) {
      return false;
    }
    delay(1);
  }
  return true;
}

//  One chirp. Hands back how long the echo took, in microseconds,
//  or NO_ANSWER or NO_ECHO.
long listenOnce() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  // Wait for the sensor to switch Echo ON. A working sensor does
  // this within a few milliseconds of every chirp.
  unsigned long asked = micros();
  while (digitalRead(echoPin) == LOW) {
    if (micros() - asked > 30000UL) {
      return NO_ANSWER;
    }
  }

  // Echo stays ON until the sound comes back.
  unsigned long started = micros();
  while (digitalRead(echoPin) == HIGH) {
    if (micros() - started > 250000UL) {
      return NO_ECHO;
    }
  }

  unsigned long took = micros() - started;
  if (took > 25000UL) {
    return NO_ECHO;   // past about 4 metres: the sensor gave up
  }
  return took;
}

void sortSmallestFirst(int numbers[], int count) {
  for (int i = 1; i < count; i++) {
    int value = numbers[i];
    int j = i - 1;
    while (j >= 0 && numbers[j] > value) {
      numbers[j + 1] = numbers[j];
      j--;
    }
    numbers[j + 1] = value;
  }
}

void printSensorResult() {
  Serial.print(F("  Distance sensor: "));

  if (sensorResult == SENSOR_OK) {
    Serial.print(F("OK - something "));
    Serial.print(sensorCm);
    Serial.println(F(" cm away."));

  } else if (sensorResult == SENSOR_STUCK) {
    Serial.println(F("STUCK ON."));
    Serial.println(F("    Unplug the sensor's VCC wire for a second, plug it"));
    Serial.println(F("    back in and press RESET. If it is still stuck, check"));
    Serial.println(F("    the Echo wire is pushed in at pin ${U.echo}."));

  } else if (sensorResult == SENSOR_NOT_ANSWERING) {
    Serial.println(F("NOT ANSWERING."));
    Serial.println(F("    Check its 4 wires: VCC to 5V, GND to GND,"));
    Serial.println(F("    Trig to pin ${U.trig}, Echo to pin ${U.echo}."));
    Serial.println(F("    Are Trig and Echo swapped?"));

  } else if (sensorResult == SENSOR_HEARS_NOTHING) {
    Serial.println(F("ANSWERS, BUT HEARS NOTHING."));
    Serial.println(F("    Point it at a wall about 30 cm away and press RESET."));
    Serial.println(F("    If it still hears nothing, try another sensor."));

  } else {
    Serial.println(F("WOBBLY."));
    Serial.print(F("    It heard something "));
    Serial.print(heardCount);
    Serial.print(F(" times out of "));
    Serial.print(READINGS);
    Serial.print(F(", from "));
    Serial.print(lowestCm);
    Serial.print(F(" to "));
    Serial.print(highestCm);
    Serial.println(F(" cm."));
    Serial.println(F("    Hold still and point it at something flat. Check the"));
    Serial.println(F("    sensor sits firmly in its mount and its wires are"));
    Serial.println(F("    pushed all the way in."));
  }
}


// ---------- the motors ----------

void checkMotors() {
  Serial.println(F("MOTORS - watch the wheels."));
  Serial.println(F("Is the car on blocks? Starting in 3 seconds..."));
  delay(3000);

  Serial.println(F("  1. IN1/IN2 side FORWARD."));
  Serial.println(F("     Only the wheels on ONE side should spin."));
  driveSide(ena, in1, in2, true, FAST);
  pauseAndStop();

  Serial.println(F("  2. IN1/IN2 side BACKWARD."));
  Serial.println(F("     The same wheels, the other way."));
  driveSide(ena, in1, in2, false, FAST);
  pauseAndStop();

  Serial.println(F("  3. IN3/IN4 side FORWARD."));
  Serial.println(F("     Only the wheels on the OTHER side should spin."));
  driveSide(enb, in3, in4, true, FAST);
  pauseAndStop();

  Serial.println(F("  4. IN3/IN4 side BACKWARD."));
  Serial.println(F("     The same wheels, the other way."));
  driveSide(enb, in3, in4, false, FAST);
  pauseAndStop();

  Serial.println(F("  5. BOTH sides FORWARD, SLOW."));
  Serial.println(F("     Both sides should spin the same way."));
  driveSide(ena, in1, in2, true, SLOW);
  driveSide(enb, in3, in4, true, SLOW);
  pauseAndStop();

  Serial.println(F("  6. BOTH sides FORWARD, FAST."));
  Serial.println(F("     Clearly faster than step 5."));
  driveSide(ena, in1, in2, true, FAST);
  driveSide(enb, in3, in4, true, FAST);
  pauseAndStop();

  Serial.println();
  Serial.println(F("IF A STEP DID NOT MATCH:"));
  Serial.println(F("  Nothing moved at all: are the batteries in and switched"));
  Serial.println(F("    on? Is the driver's GND joined to the Arduino's GND?"));
  Serial.println(F("  One side never moved: check that motor's 2 wires on the"));
  Serial.println(F("    driver, and its speed wire (ENA pin ${M.ena}, ENB pin ${M.enb})."));
  Serial.println(F("  A side went only one way: one of its IN wires is loose"));
  Serial.println(F("    (IN1 pin ${M.in1}, IN2 pin ${M.in2}, IN3 pin ${M.in3}, IN4 pin ${M.in4})."));
  Serial.println(F("  The wrong side moved, or both did: the wires on pins"));
  Serial.println(F("    ${M.enb}, ${M.in4}, ${M.in3} and ${M.in2}, ${M.in1}, ${M.ena} are mixed up between the sides."));
  Serial.println(F("  A side spun backward when it said FORWARD: swap that"));
  Serial.println(F("    motor's 2 wires on the driver."));
  Serial.println(F("  Step 6 was no faster than step 5: pull the ENA and ENB"));
  Serial.println(F("    jumper caps off the driver."));
  Serial.println();
}

void driveSide(int speedPin, int pinA, int pinB, bool forward, int speed) {
  Serial.flush();   // finish printing the step before the wheels move
  if (forward) {
    digitalWrite(pinA, HIGH);
    digitalWrite(pinB, LOW);
  } else {
    digitalWrite(pinA, LOW);
    digitalWrite(pinB, HIGH);
  }
  analogWrite(speedPin, speed);
}

void pauseAndStop() {
  delay(STEP_MS);
  stopCar();
  delay(800);
}

void stopCar() {
  analogWrite(ena, 0);
  analogWrite(enb, 0);
  digitalWrite(in1, LOW);
  digitalWrite(in2, LOW);
  digitalWrite(in3, LOW);
  digitalWrite(in4, LOW);
}


// ---------- the summary ----------

void printResults() {
  Serial.println(F("=================================="));
  Serial.println(F(" RESULTS"));
  Serial.println(F("  Servo: is the sensor pointing straight forward?"));
  printSensorResult();
  Serial.println(F("  Motors: compare steps 1 to 6 with what the wheels did."));
  Serial.println(F("=================================="));
  Serial.println(F("Done. Press RESET to check again."));
}`,
};
