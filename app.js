const firebaseConfig = {
    apiKey: "AIzaSyDf8BKAuxxDViws4NRWbiG-s9HscEg08PQ",
    authDomain: "firmen-urlaubsplaner.firebaseapp.com",
    projectId: "firmen-urlaubsplaner",
    storageBucket: "firmen-urlaubsplaner.firebasestorage.app",
    messagingSenderId: "1074926375069",
    appId: "1:1074926375069:web:023d186d8c82945bf9c474",
    measurementId: "G-BQ1K33SQFR"
};

// Firebase initialisieren
const { initializeApp, getFirestore, doc, getDoc, setDoc } = window.firebaseImports;
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// ==========================================
// 2. SYSTEM-DATEN (Feiertage & Ferien NRW)
// ==========================================
let currentYear = 2026;
let currentMode = "urlaub";
let isDragging = false;
let employees = [];

const months = ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];
const weekdays = ["SO","MO","DI","MI","DO","FR","SA"];

const holidayData = {
    2026: ["2026-01-01","2026-04-03","2026-04-06","2026-05-01","2026-05-14","2026-05-25","2026-06-04","2026-10-03","2026-11-01","2026-12-25","2026-12-26"],
    2027: ["2027-01-01","2027-03-26","2027-03-29","2027-05-01","2027-05-06","2027-05-17","2027-05-27","2027-10-03","2027-11-01","2027-12-25","2027-12-26"],
    2028: ["2028-01-01","2028-04-14","2028-04-17","2028-05-01","2028-05-25","2028-06-05","2028-06-15","2028-10-03","2028-11-01","2028-12-25","2028-12-26"]
};

const ferienData = {
    2026: [["2026-01-01","2026-01-06"],["2026-03-30","2026-04-11"],["2026-07-20","2026-09-01"],["2026-10-19","2026-10-31"],["2026-12-23","2027-01-06"]],
    2027: [["2027-01-01","2027-01-06"],["2027-03-22","2027-04-03"],["2027-07-19","2027-08-31"],["2027-10-25","2027-11-06"],["2027-12-23","2028-01-06"]],
    2028: [["2028-01-01","2028-01-08"],["2028-04-10","2028-04-22"],["2028-07-17","2028-08-29"],["2028-10-23","2028-11-04"],["2028-12-23","2029-01-06"]]
};

const undoStack = [];
const redoStack = [];

// ==========================================
// 3. HILFSFUNKTIONEN
// ==========================================
function parseDate(str) {
    const p = str.split("-");
    return new Date(parseInt(p[0]), parseInt(p[1])-1, parseInt(p[2]));
}

function fmt(date) {
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}

function inFerien(date) {
    const d = parseDate(date);
    return ferienData[currentYear].some(r => d >= parseDate(r[0]) && d <= parseDate(r[1]));
}

function defaultEmployees() {
    return [
        { name: "MA 1", rest: 0, yearly: 30, remaining: 30 },
        { name: "MA 2", rest: 0, yearly: 30, remaining: 30 },
        { name: "MA 3", rest: 0, yearly: 30, remaining: 30 }
    ];
}

// ==========================================
// 4. UNDO / REDO SYSTEM
// ==========================================
function saveState() {
    undoStack.push({
        employees: JSON.parse(JSON.stringify(employees)),
        cells: getCells()
    });
    if(undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
}

function undo() {
    if(!undoStack.length) return;
    redoStack.push({
        employees: JSON.parse(JSON.stringify(employees)),
        cells: getCells()
    });
    const state = undoStack.pop();
    employees = JSON.parse(JSON.stringify(state.employees));
    build();
    restoreCells(state.cells);
    updateStats();
}

function redo() {
    if(!redoStack.length) return;
    undoStack.push({
        employees: JSON.parse(JSON.stringify(employees)),
        cells: getCells()
    });
    const state = redoStack.pop();
    employees = JSON.parse(JSON.stringify(state.employees));
    build();
    restoreCells(state.cells);
    updateStats();
}

// ==========================================
// 5. UI GENERIERUNG (DOM)
// ==========================================
function build() {
    const planner = document.getElementById("planner");
    let dates = [];
    let current = new Date(currentYear, 0, 1);

    while(current <= new Date(currentYear, 11, 31)) {
        dates.push(new Date(current));
        current.setDate(current.getDate() + 1);
    }

    let html = `<tr class="month-row"><th class="employee-head">Mitarbeiter</th>`;
    for(let m = 0; m < 12; m++) {
        const count = dates.filter(d => d.getMonth() === m).length;
        html += `<th colspan="${count}">${months[m]}</th>`;
    }
    html += `</tr><tr class="days-row"><th class="employee-head"></th>`;

    dates.forEach(d => {
        html += `<th>${d.getDate()}<br>${weekdays[d.getDay()]}</th>`;
    });
    html += `</tr>`;

    employees.forEach((e, i) => {
        html += `
        <tr>
            <td class="employee">
                <div class="employee-card">
                    <input class="employee-name" data-index="${i}" value="${e.name}">
                    <div class="employee-stats">
                        <div>
                            <label>Resturlaub</label>
                            <input class="rest" data-index="${i}" type="number" value="${e.rest}">
                        </div>
                        <div>
                            <label>Jahresurlaub</label>
                            <input class="year" data-index="${i}" type="number" value="${e.yearly}">
                        </div>
                    </div>
                    <div class="remaining" id="r${i}"></div>
                    <button class="remove-btn" data-index="${i}">Entfernen</button>
                </div>
            </td>`;

        dates.forEach(d => {
            let cls = "day";
            const f = fmt(d);
            if(d.getDay() === 0 || d.getDay() === 6) cls += " weekend";
            if(holidayData[currentYear].includes(f)) cls += " holiday";
            if(inFerien(f)) cls += " ferien";

            html += `<td class="${cls}" data-row="${i}" data-date="${f}"></td>`;
        });
        html += `</tr>`;
    });

    planner.innerHTML = html;
    attachEvents();
    updateStats();
}

function applyMode(cell) {
    const types = ["urlaub","halb","krank","reise","home","seminar","sonst"];
    cell.classList.remove(...types);
    if(currentMode) {
        cell.classList.add(currentMode);
    }
}

function attachEvents() {
    document.querySelectorAll(".day").forEach(cell => {
        cell.addEventListener("mousedown", e => {
            isDragging = true;
            saveState();
            applyMode(cell);
            updateStats();
            save();
            e.preventDefault();
        });

        cell.addEventListener("mouseenter", () => {
            if(isDragging) {
                applyMode(cell);
                updateStats();
                save();
            }
        });
    });

    // Inputs binden
    document.querySelectorAll(".employee-name").forEach(el => {
        el.addEventListener("input", e => {
            const idx = e.target.dataset.index;
            employees[idx].name = e.target.value;
            save();
        });
    });

    document.querySelectorAll(".rest").forEach(el => {
        el.addEventListener("input", e => {
            const idx = e.target.dataset.index;
            employees[idx].rest = parseFloat(e.target.value) || 0;
            updateStats();
            save();
        });
    });

    document.querySelectorAll(".year").forEach(el => {
        el.addEventListener("input", e => {
            const idx = e.target.dataset.index;
            employees[idx].yearly = parseFloat(e.target.value) || 0;
            updateStats();
            save();
        });
    });

    document.querySelectorAll(".remove-btn").forEach(btn => {
        btn.onclick = (e) => {
            const idx = parseInt(e.target.dataset.index);
            removeEmployee(idx);
        };
    });
}

function updateStats() {
    employees.forEach((e, i) => {
        const rest = parseFloat(e.rest) || 0;
        const year = parseFloat(e.yearly) || 0;
        const total = rest + year;
        let used = 0;

        document.querySelectorAll(`[data-row="${i}"]`).forEach(cell => {
            const weekend = cell.classList.contains("weekend");
            if(cell.classList.contains("urlaub")) used += 1;
            if(cell.classList.contains("halb")) used += 0.5;
            if(cell.classList.contains("reise") && weekend) used -= 1;
        });

        const remaining = total - used;
        const label = document.getElementById(`r${i}`);
        if(label) {
            label.innerHTML = `Gesamt: ${total} • Verbr: ${used} • Rest: <b>${remaining}</b>`;
        }
        e.remaining = remaining;
    });
}

function addEmployee() {
    saveState();
    employees.push({
        name: `Neuer MA`,
        rest: 0,
        yearly: 30,
        remaining: 30
    });
    build();
    save();
}

function removeEmployee(index) {
    if(!confirm("Mitarbeiter entfernen?")) return;
    saveState();
    
    const cells = getCells();
    employees.splice(index, 1);
    
    // Reihen-IDs der verbliebenen Zellen anpassen
    const adjustedCells = cells
        .filter(c => c.row != index)
        .map(c => {
            if(c.row > index) {
                return { ...c, row: String(c.row - 1) };
            }
            return c;
        });

    build();
    restoreCells(adjustedCells);
    updateStats();
    save();
}

function getCells() {
    const result = [];
    document.querySelectorAll(".day").forEach(cell => {
        const types = ["urlaub","halb","krank","reise","home","seminar","sonst"];
        let found = "";
        types.forEach(t => {
            if(cell.classList.contains(t)) found = t;
        });
        if(found) {
            result.push({
                row: cell.dataset.row,
                date: cell.dataset.date,
                type: found
            });
        }
    });
    return result;
}

function restoreCells(cells) {
    cells.forEach(c => {
        const el = document.querySelector(`[data-row="${c.row}"][data-date="${c.date}"]`);
        if(el) {
            el.classList.add(c.type);
        }
    });
}

// ==========================================
// 6. FIREBASE SPEICHER-LOGIK (Korrigiert & Abgesichert)
// ==========================================
async function save() {
    updateStats();
    
    // Verhindern, dass leere Datenstände aus Versehen über bestehende Jahre gespeichert werden
    if (!employees || employees.length === 0) {
        console.warn("Speichern abgebrochen: Keine Mitarbeiter-Daten vorhanden (Schutz vor Überschreiben).");
        return;
    }

    try {
        const docRef = doc(db, "planner_data", `year_${currentYear}`);
        await setDoc(docRef, {
            employees: employees,
            cells: getCells()
        });
        console.log(`Erfolgreich für das Jahr ${currentYear} in Firebase gespeichert!`);
    } catch (e) {
        console.error("Fehler beim Speichern in Firebase: ", e);
    }
}

async function load() {
    try {
        const docRef = doc(db, "planner_data", `year_${currentYear}`);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
            const data = docSnap.data();
            // Nur laden, wenn auch wirklich Mitarbeiter im Datensatz existieren
            if (data.employees && data.employees.length > 0) {
                employees = data.employees;
                build();
                restoreCells(data.cells || []);
                updateStats();
                console.log(`Daten für ${currentYear} erfolgreich geladen.`);
                return;
            }
        }
        
        // Falls für das ausgewählte Jahr keine Daten existieren:
        console.log(`Keine Daten für ${currentYear} gefunden. Versuche Vorjahresdaten zu übernehmen...`);
        employees = await loadPreviousYearRemaining();
        build();
        // Direkt einmalig für das neue Jahr abspeichern
        await save();

    } catch (e) {
        console.error("Fehler beim Laden aus Firebase: ", e);
        employees = defaultEmployees();
        build();
    }
}

async function loadPreviousYearRemaining() {
    try {
        const prevYear = currentYear - 1;
        const docRef = doc(db, "planner_data", `year_${prevYear}`);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
            const data = docSnap.data();
            if (data.employees && data.employees.length > 0) {
                console.log(`Mitarbeiter aus dem Vorjahr ${prevYear} erfolgreich ermittelt.`);
                return data.employees.map(e => ({
                    name: e.name || "Mitarbeiter",
                    rest: Math.max(0, Number(e.remaining || 0)), // Resturlaub wird zum neuen Resturlaub
                    yearly: 30, // Standardmäßiger neuer Jahresurlaub
                    remaining: Math.max(0, Number(e.remaining || 0)) + 30
                }));
            }
        }
    } catch (e) {
        console.error("Fehler beim Laden des Vorjahres: ", e);
    }
    
    // Fallback falls es auch kein Vorjahr gibt
    return defaultEmployees();
}

// ==========================================
// 7. EVENT LISTENERS & INITIALISIERUNG
// ==========================================
document.addEventListener("mouseup", () => { isDragging = false; });

// Hier lag das Problem: Erst sauber speichern, DANN das Jahr ändern und neu laden!
document.getElementById("yearSelect").addEventListener("change", async e => {
    // 1. Sichere die aktuellen Daten des alten Jahres
    await save();
    
    // 2. Jetzt erst die Variable des Jahres umschalten
    currentYear = parseInt(e.target.value);
    
    // 3. Den Planer leeren, damit wir nicht versehentlich Reste anzeigen
    const planner = document.getElementById("planner");
    planner.innerHTML = "<tr><td>Lade Daten aus Firebase...</td></tr>";
    
    // 4. Daten des neuen Jahres laden
    await load();
});

// Steuerungselemente binden
document.querySelectorAll(".mode-btn").forEach(btn => {
    btn.onclick = () => {
        document.querySelectorAll(".mode-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        currentMode = btn.dataset.mode;
    };
});

document.getElementById("addEmployeeBtn").onclick = addEmployee;
document.getElementById("undoBtn").onclick = undo;
document.getElementById("redoBtn").onclick = redo;
document.getElementById("saveBtn").onclick = save;
document.getElementById("loadBtn").onclick = load;

// App starten
load();
