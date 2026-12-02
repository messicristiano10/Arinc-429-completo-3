const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');
const { SerialPort } = require('serialport');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// --- CONFIGURACIÓN MYSQL ---
const dbConfig = {
    host: 'localhost',
    user: 'root',      // Cambiar si tu usuario MySQL es distinto
    password: 'Hector08',      // Colocar tu contraseña de MySQL
    database: 'arinc429_db'
};

// --- CONFIGURACIÓN PUERTO SERIE (Bloque 2 -> Bloque 3 Arduino) ---
// Cambia 'COM3' por el puerto donde esté conectado tu Arduino (ej: COM4, /dev/ttyUSB0)
const PUERTO_COM = 'COM3';
let serialPort = null;

try {
    serialPort = new SerialPort({ path: PUERTO_COM, baudRate: 9600, autoOpen: false });
    serialPort.open((err) => {
        if (err) {
            console.warn(`[AVISO SERIAL] No se pudo abrir ${PUERTO_COM} (${err.message}). El sistema funcionará en modo simulación.`);
        } else {
            console.log(`[OK SERIAL] Conectado a Arduino en ${PUERTO_COM}`);
        }
    });
} catch (e) {
    console.warn('[AVISO SERIAL] Puerto serie no disponible.');
}

// --- FUNCIÓN GENERADORA DE PALABRA ARINC 429 (32 BITS) ---
function generarArinc429(labelOctal, valor, min, max) {
    // 1. Bits 1-8: Label (Octal a 8 bits, transmitido LSB primero según norma ARINC 429)
    let labelDec = parseInt(labelOctal, 8) & 0xFF;
    let labelBits = labelDec.toString(2).padStart(8, '0').split('').reverse().join('');

    // 2. Bits 9-10: SDI (Source/Destination Identifier) -> '00'
    let sdiBits = '00';

    // 3. Bits 11-29: Data Field (19 bits - resolución escalada entre min y max)
    // Usamos 18 bits para magnitud (0 a 262143) y bit 29 como signo (0 = positivo, 1 = negativo)
    let signoBit = valor < 0 ? '1' : '0';
    let rango = max - min;
    let normalizado = rango > 0 ? Math.abs(valor - min) / rango : 0;
    let dataInt = Math.round(normalizado * 262143) & 0x3FFFF;
    let dataBits = dataInt.toString(2).padStart(18, '0') + signoBit;

    // 4. Bits 30-31: SSM (Sign/Status Matrix) -> '11' (Normal Operation)
    let ssmBits = '11';

    // Ensamblamos los primeros 31 bits (del bit 31 al bit 1)
    let primeros31 = ssmBits + dataBits + sdiBits + labelBits;

    // 5. Bit 32: Paridad Impar (Odd Parity)
    let cantidadUnos = primeros31.split('').filter(b => b === '1').length;
    let paridadBit = (cantidadUnos % 2 === 0) ? '1' : '0';

    // Palabra final de 32 bits (Bit 32 MSB ... Bit 1 LSB)
    let palabra32 = paridadBit + primeros31;
    let hex = parseInt(palabra32, 2).toString(16).toUpperCase().padStart(8, '0');

    return { binario: palabra32, hex };
}

function enviarPorSerial(palabra32) {
    if (serialPort && serialPort.isOpen) {
        serialPort.write(palabra32 + '\n', (err) => {
            if (err) console.error('Error enviando por serial:', err.message);
            else console.log(`[SERIAL TX] Enviado a Arduino: ${palabra32}`);
        });
    } else {
        console.log(`[SIMULACIÓN SERIAL TX] Palabra 32 bits: ${palabra32}`);
    }
}

// ==========================================
// RUTAS CRUD: INSTRUMENTOS AERONÁUTICOS
// ==========================================
app.get('/api/instrumentos', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [rows] = await conn.execute('SELECT * FROM instrumentos ORDER BY id DESC');
        await conn.end();
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/instrumentos', async (req, res) => {
    const { nombre, label_octal, minimo, maximo, unidad } = req.body;
    if (parseFloat(minimo) >= parseFloat(maximo)) {
        return res.status(400).json({ error: 'El valor mínimo debe ser menor al máximo.' });
    }
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [result] = await conn.execute(
            'INSERT INTO instrumentos (nombre, label_octal, minimo, maximo, unidad) VALUES (?, ?, ?, ?, ?)',
            [nombre, label_octal || '203', minimo, maximo, unidad || '']
        );
        await conn.end();
        res.json({ id: result.insertId, mensaje: 'Instrumento creado' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/instrumentos/:id', async (req, res) => {
    const { nombre, label_octal, minimo, maximo, unidad } = req.body;
    if (parseFloat(minimo) >= parseFloat(maximo)) {
        return res.status(400).json({ error: 'El valor mínimo debe ser menor al máximo.' });
    }
    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute(
            'UPDATE instrumentos SET nombre=?, label_octal=?, minimo=?, maximo=?, unidad=? WHERE id=?',
            [nombre, label_octal, minimo, maximo, unidad, req.params.id]
        );
        await conn.end();
        res.json({ mensaje: 'Instrumento actualizado' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/instrumentos/:id', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute('DELETE FROM instrumentos WHERE id=?', [req.params.id]);
        await conn.end();
        res.json({ mensaje: 'Instrumento eliminado' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// RUTAS CRUD: ENVÍOS ARINC 429
// ==========================================
app.get('/api/envios', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [rows] = await conn.execute(`
            SELECT e.*, i.nombre AS instrumento_nombre, i.label_octal, i.minimo, i.maximo, i.unidad 
            FROM envios e 
            JOIN instrumentos i ON e.instrumento_id = i.id 
            ORDER BY e.id DESC
        `);
        await conn.end();
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/envios', async (req, res) => {
    const { instrumento_id, valor } = req.body;
    const valNum = parseFloat(valor);

    try {
        const conn = await mysql.createConnection(dbConfig);
        const [instRows] = await conn.execute('SELECT * FROM instrumentos WHERE id=?', [instrumento_id]);
        if (instRows.length === 0) {
            await conn.end();
            return res.status(404).json({ error: 'Instrumento no encontrado.' });
        }

        const inst = instRows[0];
        const min = parseFloat(inst.minimo);
        const max = parseFloat(inst.maximo);

        // Validación estricta de rango [minimo, maximo]
        if (isNaN(valNum) || valNum < min || valNum > max) {
            await conn.end();
            return res.status(400).json({
                error: `Valor fuera de rango. Para ${inst.nombre} debe estar entre ${min} y ${max} ${inst.unidad}.`
            });
        }

        // Determinar código ARINC 429 de 32 bits
        const arinc = generarArinc429(inst.label_octal, valNum, min, max);

        // Guardar en MySQL
        const [result] = await conn.execute(
            'INSERT INTO envios (instrumento_id, valor, codigo_binario, codigo_hex) VALUES (?, ?, ?, ?)',
            [instrumento_id, valNum, arinc.binario, arinc.hex]
        );
        await conn.end();

        // Enviar palabra de 32 bits al puerto Serial (Arduino)
        enviarPorSerial(arinc.binario);

        res.json({
            id: result.insertId,
            codigo_binario: arinc.binario,
            codigo_hex: arinc.hex,
            min,
            max,
            valor: valNum
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/envios/:id', async (req, res) => {
    const { instrumento_id, valor } = req.body;
    const valNum = parseFloat(valor);

    try {
        const conn = await mysql.createConnection(dbConfig);
        const [instRows] = await conn.execute('SELECT * FROM instrumentos WHERE id=?', [instrumento_id]);
        if (instRows.length === 0) {
            await conn.end();
            return res.status(404).json({ error: 'Instrumento no encontrado.' });
        }

        const inst = instRows[0];
        const min = parseFloat(inst.minimo);
        const max = parseFloat(inst.maximo);

        if (isNaN(valNum) || valNum < min || valNum > max) {
            await conn.end();
            return res.status(400).json({
                error: `Valor fuera de rango (${min} a ${max}).`
            });
        }

        const arinc = generarArinc429(inst.label_octal, valNum, min, max);

        await conn.execute(
            'UPDATE envios SET instrumento_id=?, valor=?, codigo_binario=?, codigo_hex=? WHERE id=?',
            [instrumento_id, valNum, arinc.binario, arinc.hex, req.params.id]
        );
        await conn.end();

        enviarPorSerial(arinc.binario);

        res.json({
            mensaje: 'Envío actualizado y retransmitido',
            codigo_binario: arinc.binario,
            codigo_hex: arinc.hex,
            min,
            max,
            valor: valNum
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/envios/:id', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute('DELETE FROM envios WHERE id=?', [req.params.id]);
        await conn.end();
        res.json({ mensaje: 'Envío eliminado' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Servidor ARINC 429 corriendo en http://localhost:${PORT}`);
});