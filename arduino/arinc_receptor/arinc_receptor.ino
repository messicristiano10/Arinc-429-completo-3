// Bloque 3: Arduino - Receptor Serial y Generador de Bus ARINC 429 (RZ Bipolar)
// Pines hacia el circuito electrónico elevador de tensión (5V -> +/-10V o 12V)
const int PIN_DATA_A = 8; // Línea HI (A)
const int PIN_DATA_B = 9; // Línea LO (B)

// Velocidad ARINC 429 Low-Speed = 12.5 kbps (Periodo de bit = 80 us: 40 us pulso + 40 us NULL)
const unsigned int HALF_BIT_US = 40;

String bufferSerial = "";

void setup() {
  Serial.begin(9600);
  pinMode(PIN_DATA_A, OUTPUT);
  pinMode(PIN_DATA_B, OUTPUT);
  
  // Estado reposo (NULL): ambas líneas en LOW
  digitalWrite(PIN_DATA_A, LOW);
  digitalWrite(PIN_DATA_B, LOW);
}

void transmitirPalabraARINC429(String palabra32) {
  // En ARINC 429 se transmite primero el Bit 1 (LSB) hasta el Bit 32 (MSB)
  // Nuestro string viene ordenado [Bit32 ... Bit1], así que recorremos de derecha a izquierda
  for (int i = 31; i >= 0; i--) {
    char bitActual = palabra32.charAt(i);
    
    if (bitActual == '1') {
      // Estado HI (+1)
      digitalWrite(PIN_DATA_A, HIGH);
      digitalWrite(PIN_DATA_B, LOW);
    } else {
      // Estado LO (-1)
      digitalWrite(PIN_DATA_A, LOW);
      digitalWrite(PIN_DATA_B, HIGH);
    }
    delayMicroseconds(HALF_BIT_US);

    // Retorno a cero (NULL) en la segunda mitad del bit
    digitalWrite(PIN_DATA_A, LOW);
    digitalWrite(PIN_DATA_B, LOW);
    delayMicroseconds(HALF_BIT_US);
  }
  
  // Gap mínimo entre palabras (4 bits = 320 us)
  delayMicroseconds(320);
}

void loop() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n') {
      bufferSerial.trim();
      if (bufferSerial.length() == 32) {
        transmitirPalabraARINC429(bufferSerial);
      }
      bufferSerial = "";
    } else {
      bufferSerial += c;
    }
  }
}