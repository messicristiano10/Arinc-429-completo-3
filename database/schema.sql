CREATE DATABASE IF NOT EXISTS arinc429_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE arinc429_db;

CREATE TABLE IF NOT EXISTS instrumentos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    label_octal VARCHAR(3) NOT NULL DEFAULT '203',
    minimo DECIMAL(10, 2) NOT NULL,
    maximo DECIMAL(10, 2) NOT NULL,
    unidad VARCHAR(20) DEFAULT 'ft',
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS envios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    instrumento_id INT NOT NULL,
    valor DECIMAL(10, 2) NOT NULL,
    codigo_binario VARCHAR(32) NOT NULL,
    codigo_hex VARCHAR(8) NOT NULL,
    fecha_envio TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (instrumento_id) REFERENCES instrumentos(id) ON DELETE CASCADE
);

INSERT INTO instrumentos (nombre, label_octal, minimo, maximo, unidad) VALUES
('Altímetro Barométrico', '203', 0.00, 50000.00, 'ft'),
('Velocímetro (IAS)', '204', 0.00, 600.00, 'kts'),
('Variómetro (VSI)', '212', -6000.00, 6000.00, 'ft/min');