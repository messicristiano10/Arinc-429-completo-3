let instrumentosCache = [];
let audioCtx = null;
let oscillator = null;
let gainNode = null;

// --- SALIDA DE TENSIÓN POR AURICULAR (WEB AUDIO API) ---
// Genera una portadora de 1 kHz cuya amplitud (tensión pico en el jack de audio)
// es directamente proporcional a la posición del valor entre [minimo, maximo].
function emitirTensionAuricular(valor, min, max) {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        oscillator = audioCtx.createOscillator();
        gainNode = audioCtx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(1000, audioCtx.currentTime); // 1 kHz estable para medir con tester AC o rectificador
        gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.start();
    }

    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    // Normalizar valor entre 0.0 y 1.0 (0% a 100% de amplitud de salida de placa de sonido)
    let proporcion = (max > min) ? (valor - min) / (max - min) : 0;
    proporcion = Math.max(0, Math.min(1, proporcion));

    gainNode.gain.setTargetAtTime(proporcion, audioCtx.currentTime, 0.02);

    // Estimación referencial (la salida de línea estándar suele llegar a ~1.0 Vrms / 1.41 Vp)
    const voltajeEstimado = (proporcion * 1.0).toFixed(2);
    document.getElementById('audioStatus').innerText =
        `Salida Auricular Activa: ${(proporcion * 100).toFixed(1)}% Amplitud (~${voltajeEstimado} Vrms @ 1kHz)`;
}

// --- CARGA INICIAL ---
document.addEventListener('DOMContentLoaded', () => {
    cargarInstrumentos();
    cargarEnvios();
});

// ==========================================
// LÓGICA CRUD INSTRUMENTOS
// ==========================================
async function cargarInstrumentos() {
    const res = await fetch('/api/instrumentos');
    instrumentosCache = await res.json();

    const tbody = document.getElementById('tablaInstrumentos');
    const select = document.getElementById('envioInstrumento');
    tbody.innerHTML = '';
    select.innerHTML = '<option value="">-- Seleccione un instrumento --</option>';

    instrumentosCache.forEach(inst => {
        tbody.innerHTML += `
            <tr>
                <td>${inst.id}</td>
                <td>${inst.nombre}</td>
                <td>${inst.label_octal}</td>
                <td>${inst.minimo} a ${inst.maximo} ${inst.unidad}</td>
                <td>
                    <button class="btn-warn" onclick="editarInstrumento(${inst.id})">Editar</button>
                    <button class="btn-danger" onclick="eliminarInstrumento(${inst.id})">Borrar</button>
                </td>
            </tr>
        `;
        select.innerHTML += `<option value="${inst.id}">${inst.nombre} [${inst.minimo} a ${inst.maximo} ${inst.unidad}]</option>`;
    });
}

document.getElementById('formInstrumento').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorDiv = document.getElementById('errorInst');
    errorDiv.innerText = '';

    const id = document.getElementById('instId').value;
    const payload = {
        nombre: document.getElementById('instNombre').value,
        label_octal: document.getElementById('instLabel').value,
        minimo: parseFloat(document.getElementById('instMin').value),
        maximo: parseFloat(document.getElementById('instMax').value),
        unidad: document.getElementById('instUnidad').value
    };

    const url = id ? `/api/instrumentos/${id}` : '/api/instrumentos';
    const method = id ? 'PUT' : 'POST';

    const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (!res.ok) {
        errorDiv.innerText = data.error;
        return;
    }
    resetFormInst();
    cargarInstrumentos();
    cargarEnvios();
});

function editarInstrumento(id) {
    const inst = instrumentosCache.find(i => i.id === id);
    if (!inst) return;
    document.getElementById('instId').value = inst.id;
    document.getElementById('instNombre').value = inst.nombre;
    document.getElementById('instLabel').value = inst.label_octal;
    document.getElementById('instMin').value = inst.minimo;
    document.getElementById('instMax').value = inst.maximo;
    document.getElementById('instUnidad').value = inst.unidad;
    document.getElementById('btnGuardarInst').innerText = 'Actualizar Instrumento';
}

async function eliminarInstrumento(id) {
    if (!confirm('¿Eliminar instrumento y sus envíos asociados?')) return;
    await fetch(`/api/instrumentos/${id}`, { method: 'DELETE' });
    cargarInstrumentos();
    cargarEnvios();
}

function resetFormInst() {
    document.getElementById('formInstrumento').reset();
    document.getElementById('instId').value = '';
    document.getElementById('btnGuardarInst').innerText = 'Guardar Instrumento';
    document.getElementById('errorInst').innerText = '';
}

// ==========================================
// LÓGICA CRUD ENVÍOS
// ==========================================
document.getElementById('envioInstrumento').addEventListener('change', (e) => {
    const inst = instrumentosCache.find(i => i.id == e.target.value);
    const lbl = document.getElementById('labelRangoPermitido');
    if (inst) {
        lbl.innerText = `Valor a Enviar (Permitido: ${inst.minimo} a ${inst.maximo} ${inst.unidad}):`;
    } else {
        lbl.innerText = 'Valor a Enviar:';
    }
});

async function cargarEnvios() {
    const res = await fetch('/api/envios');
    const envios = await res.json();

    const tbody = document.getElementById('tablaEnvios');
    tbody.innerHTML = '';

    envios.forEach(env => {
        // Formatear los 32 bits separados por campos ARINC (P | SSM | DATA | SDI | LABEL)
        const b = env.codigo_binario;
        const formateado = `${b[0]} ${b.slice(1,3)} ${b.slice(3,22)} ${b.slice(22,24)} ${b.slice(24,32)}`;

        tbody.innerHTML += `
            <tr>
                <td>${env.id}</td>
                <td>${env.instrumento_nombre}</td>
                <td><strong>${env.valor}</strong> ${env.unidad}</td>
                <td class="mono">${formateado}<br><span style="color:#94a3b8">HEX: 0x${env.codigo_hex}</span></td>
                <td>
                    <button class="btn-warn" onclick="editarEnvio(${env.id}, ${env.instrumento_id}, ${env.valor})">Editar</button>
                    <button class="btn-danger" onclick="eliminarEnvio(${env.id})">Borrar</button>
                </td>
            </tr>
        `;
    });
}

document.getElementById('formEnvio').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorDiv = document.getElementById('errorEnvio');
    errorDiv.innerText = '';

    const id = document.getElementById('envioId').value;
    const instrumento_id = parseInt(document.getElementById('envioInstrumento').value);
    const valor = parseFloat(document.getElementById('envioValor').value);

    // Validación rápida en frontend antes de llamar al servidor
    const inst = instrumentosCache.find(i => i.id === instrumento_id);
    if (inst && (valor < parseFloat(inst.minimo) || valor > parseFloat(inst.maximo))) {
        errorDiv.innerText = `Error: El valor ${valor} está fuera del rango [${inst.minimo}, ${inst.maximo}].`;
        return;
    }

    const url = id ? `/api/envios/${id}` : '/api/envios';
    const method = id ? 'PUT' : 'POST';

    const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instrumento_id, valor })
    });
    const data = await res.json();

    if (!res.ok) {
        errorDiv.innerText = data.error;
        return;
    }

    // Activar segunda salida por auricular con la tensión proporcional
    emitirTensionAuricular(data.valor, data.min, data.max);

    resetFormEnvio();
    cargarEnvios();
});

function editarEnvio(id, instrumento_id, valor) {
    document.getElementById('envioId').value = id;
    document.getElementById('envioInstrumento').value = instrumento_id;
    document.getElementById('envioValor').value = valor;
    document.getElementById('btnGuardarEnvio').innerText = 'Actualizar y Retransmitir';
}

async function eliminarEnvio(id) {
    if (!confirm('¿Eliminar este registro de envío?')) return;
    await fetch(`/api/envios/${id}`, { method: 'DELETE' });
    cargarEnvios();
}

function resetFormEnvio() {
    document.getElementById('formEnvio').reset();
    document.getElementById('envioId').value = '';
    document.getElementById('btnGuardarEnvio').innerText = 'Transmitir y Guardar Envío';
    document.getElementById('errorEnvio').innerText = '';
}