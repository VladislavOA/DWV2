// --- CONFIG & GLOBALS ---
const API_URL = "http://localhost:5000";
let scene, camera, renderer, globe, controls, trendChart;
let points = [];
let isPlaying = false;
let currentTime = 0;
let timerInterval = null;

// --- UTILITIES ---
function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const seconds = Math.floor(totalSeconds % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
}

// Convert Lat/Lon to 3D Sphere coordinates
function latLonToVector(lat, lon, radius) {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lon + 180) * (Math.PI / 180);
    return new THREE.Vector3(
        -radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta)
    );
}

// --- CHART.JS SETUP ---
function initChart() {
    const ctx = document.getElementById('trendChart').getContext('2d');
    trendChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: Array(20).fill(""),
            datasets: [{
                data: Array(20).fill(0),
                borderColor: '#00ff88',
                backgroundColor: 'rgba(0, 255, 136, 0.1)',
                fill: true,
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: { legend: { display: false } },
            scales: {
                y: { beginAtZero: true, grid: { color: '#222' } },
                x: { display: false }
            }
        }
    });
}

// --- THREE.JS GLOBE SETUP ---
function initThree() {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    document.getElementById('globe-container').appendChild(renderer.domElement);

    // Globe
    const loader = new THREE.TextureLoader();
    const texture = loader.load('https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg');
    const geometry = new THREE.SphereGeometry(5, 64, 64);
    const material = new THREE.MeshPhongMaterial({ map: texture, shininess: 5 });
    globe = new THREE.Mesh(geometry, material);
    scene.add(globe);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(5, 3, 5);
    scene.add(sun);

    camera.position.z = 12;
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    animate();
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();

    const now = Date.now();
    points.forEach((p, index) => {
        const age = (now - p.timestamp) / 1000;
        if (age > 10) {
            scene.remove(p.mesh);
            points.splice(index, 1);
        } else {
            const s = 1 - (age / 10);
            p.mesh.scale.set(s, s, s);
        }
    });

    renderer.render(scene, camera);
}

function createPoint(lat, lon, isSuspicious) {
    const pos = latLonToVector(lat, lon, 5.05);
    const mat = new THREE.MeshBasicMaterial({ color: isSuspicious ? 0xff4d4d : 0x00ff88 });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), mat);
    mesh.position.copy(pos);
    scene.add(mesh);
    points.push({ mesh, timestamp: Date.now() });
}

// --- DATA & UI UPDATES ---
function updateUI(packets) {
    const list = document.getElementById('packetList');

    // Update Chart
    trendChart.data.datasets[0].data.push(packets.length);
    trendChart.data.datasets[0].data.shift();
    trendChart.update();

    // Update Points and Feed
    packets.forEach(p => {
        const isSusp = p.suspicious > 0;
        createPoint(p.Latitude, p.Longitude, isSusp);

        const row = document.createElement('div');
        row.className = `packet-row ${isSusp ? 'suspicious' : 'normal'}`;
        row.innerHTML = `<strong>${p['ip address']}</strong> | ${p.Latitude.toFixed(1)}, ${p.Longitude.toFixed(1)}`;
        list.prepend(row);
        if (list.children.length > 10) list.lastChild.remove();
    });
}

// --- CONTROLS LOGIC ---
const playBtn = document.getElementById('playBtn');
const timeline = document.getElementById('timeline');
const speedSelect = document.getElementById('speedSelect');
const timeDisplay = document.getElementById('timeDisplay');

async function triggerBackend() {
    const speed = parseFloat(speedSelect.value);
    // Send -1 for timestamp if we want to stop the sender
    const tsToSend = isPlaying ? parseInt(currentTime) : -1;

    try {
        await fetch(`${API_URL}/control`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ start_timestamp: tsToSend, speed: speed })
        });
    } catch (e) { console.error("Control Error:", e); }
}

playBtn.onclick = () => {
    isPlaying = !isPlaying;
    playBtn.innerText = isPlaying ? "STOP" : "PLAY";
    playBtn.style.backgroundColor = isPlaying ? "#ff4d4d" : "#0088ff";

    if (isPlaying) {
        timerInterval = setInterval(() => {
            currentTime += 1 * parseFloat(speedSelect.value);

            if (currentTime >= 600) {
                currentTime = 600;
                isPlaying = false;
                playBtn.innerText = "PLAY";
                playBtn.style.backgroundColor = "#0088ff";
                clearInterval(timerInterval);
                triggerBackend();
            }

            timeline.value = currentTime;
            timeDisplay.innerText = `${formatTime(currentTime)} / 10:00`;
        }, 1000);
    } else {
        clearInterval(timerInterval);
    }
    triggerBackend();
};

timeline.oninput = () => {
    currentTime = parseInt(timeline.value);
    timeDisplay.innerText = `${formatTime(currentTime)} / 10:00`;
};

timeline.onchange = () => {
    if (isPlaying) triggerBackend();
};

speedSelect.onchange = () => {
    if (isPlaying) triggerBackend();
};

// --- INITIALIZATION ---
initThree();
initChart();

// High-frequency polling (4 times per second) for smooth point updates
setInterval(async () => {
    if (!isPlaying) return;
    try {
        const res = await fetch(`${API_URL}/collected`);
        if (res.ok) {
            const data = await res.json();
            if (data.length > 0) updateUI(data);
        }
    } catch (e) {}
}, 100);