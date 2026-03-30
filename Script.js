const API_URL = "https://script.google.com/macros/s/AKfycbyafGr70BHjYU5Kgfz8b2eqIDphWOCFxKZvpyS5vQ7-Jdk9Hd5vJ5iCQ6RDAHq5PSH8OQ/exec";
const EMPLOYEE_SHEET_ID = '1AZpO9_zIn_L__rP0AcYHemx0xlkoHgcLsf0d4lu76HI';
const PUBLISHED_DOC_ID = '2PACX-1vTyJBW-xUYxNwN0qlD7YiiVzZcJg2uf-Lh-C1Ov3Deqq9ML-gwV6MHk_63iPmAE_VNO1PdDnHvuROd';
const EMPLOYEE_SHEET_NAME = 'พนักงาน';
const LOCATION_SHEET_NAME = 'ที่ทำงาน';
const COOLDOWN_MINUTES = 3; 
const PUBLISHED_BASE_URL = `https://docs.google.com/spreadsheets/d/e/${PUBLISHED_DOC_ID}`;
let publishedSheetGids = {};

function getEmployeeCsvUrls(gid = null) {
    const urls = [
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&sheet=${encodeURIComponent(EMPLOYEE_SHEET_NAME)}`,
        `${PUBLISHED_BASE_URL}/pub?output=csv&sheet=${encodeURIComponent(EMPLOYEE_SHEET_NAME)}`,
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(EMPLOYEE_SHEET_NAME)}`
    ];
    if (gid) {
        urls.unshift(`${PUBLISHED_BASE_URL}/pub?output=csv&gid=${gid}`);
    }
    urls.push(
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&gid=0`,
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&gid=1`,
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&gid=2`
    );
    return urls;
}

function getLocationCsvUrls(gid = null) {
    const urls = [
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&sheet=${encodeURIComponent(LOCATION_SHEET_NAME)}`,
        `${PUBLISHED_BASE_URL}/pub?output=csv&sheet=${encodeURIComponent(LOCATION_SHEET_NAME)}`,
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(LOCATION_SHEET_NAME)}`
    ];
    if (gid) {
        urls.unshift(`${PUBLISHED_BASE_URL}/pub?output=csv&gid=${gid}`);
    }
    urls.push(
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&gid=0`,
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&gid=1`,
        `https://docs.google.com/spreadsheets/d/${EMPLOYEE_SHEET_ID}/export?format=csv&gid=2`
    );
    return urls;
}

async function resolvePublishedSheetGid(sheetName) {
    if (publishedSheetGids[sheetName]) return publishedSheetGids[sheetName];
    try {
        const url = `${PUBLISHED_BASE_URL}/pubhtml`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Publish HTML fetch failed: ${res.status}`);
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const anchors = Array.from(doc.querySelectorAll('a[href*="?gid="]'));
        const targetName = sheetName.trim().toLowerCase();
        for (const anchor of anchors) {
            const name = anchor.textContent.trim().toLowerCase();
            if (name === targetName) {
                const href = anchor.getAttribute('href') || '';
                const match = href.match(/[?&]gid=(\d+)/);
                if (match) {
                    publishedSheetGids[sheetName] = match[1];
                    return match[1];
                }
            }
        }

        const regex = /href="[^"]*\?gid=(\d+)[^"]*"[^>]*>([^<]+)<\/a>/gi;
        let match;
        while ((match = regex.exec(html))) {
            if (match[2].trim().toLowerCase() === targetName) {
                publishedSheetGids[sheetName] = match[1];
                return match[1];
            }
        }
    } catch (err) {
        console.warn(`Failed to resolve published gid for ${sheetName}:`, err);
    }
    return null;
}
let selectedShiftName = "";
let selectedDepartment = "";
let employeesData = [];
let employeesByDepartment = {};
let departments = [];
let locations = [];
let isProcessing = false;
let datesSet1 = [];
let datesSet2 = [];
let currentLeaveType = "";

// --- 1. เริ่มต้นระบบ ---
window.onload = () => {
    fetchInitialData();
    // ตั้งเวลาอัปเดตกิจกรรมล่าสุดทุก 1 นาที (Auto Refresh Recent)
    setInterval(loadRecentActivities, 60000);
};

async function fetchInitialData() {
    const depEl = document.getElementById('depList');
    const empEl = document.getElementById('empList');
    const locEl = document.getElementById('locList');

    try {
        const csvResult = await loadEmployeesFromCSV();
        if (csvResult) {
            employeesByDepartment = csvResult.employeesByDepartment;
            departments = csvResult.departments;
        }

        const res = await fetch(API_URL + "?action=getData");
        const data = await res.json();

        if (!departments.length) {
            employeesData = data.employees || [];
            employeesByDepartment = {};
            departments = [];

            if (data.employeesByDepartment && typeof data.employeesByDepartment === 'object') {
                employeesByDepartment = data.employeesByDepartment;
                departments = Object.keys(employeesByDepartment);
            } else if (employeesData.length > 0 && typeof employeesData[0] === 'object') {
                employeesData.forEach(emp => {
                    const name = emp.name || emp.employee || emp.label || "";
                    const group = (emp.department || emp.group || emp.dept || emp.team || emp.section || "อื่นๆ").toString().trim();
                    if (!name) return;
                    if (!employeesByDepartment[group]) employeesByDepartment[group] = [];
                    employeesByDepartment[group].push(name);
                });
                departments = Object.keys(employeesByDepartment);
            } else if (Array.isArray(employeesData) && employeesData.length > 0 && typeof employeesData[0] === 'string') {
                employeesByDepartment = { 'พนักงานทั้งหมด': employeesData.map(name => name.toString().trim()).filter(Boolean) };
                departments = ['พนักงานทั้งหมด'];
            } else if (data.departments && Array.isArray(data.departments)) {
                departments = data.departments;
            }
        }

        if (departments.length === 0) {
            departments = ['Admin', 'Marketing', 'Graphics'];
        }

        if (depEl) {
            depEl.innerHTML = '<option value="">-- เลือกแผนก --</option>' + departments.map(dep => `<option value="${dep}">${dep}</option>`).join('');
            depEl.disabled = false;
        }
        locations = Array.isArray(data.locations) ? data.locations : [];
        if (locations.length === 0) {
            const csvLocations = await loadLocationsFromCSV();
            locations = Array.isArray(csvLocations) ? csvLocations : locations;
        }
        renderLocationOptions();
        if (locEl) {
            locEl.disabled = false;
        }

        if (empEl) {
            if (depEl) {
                empEl.innerHTML = '<option value="">-- เลือกแผนกก่อน --</option>';
                empEl.disabled = true;
            } else {
                const allEmployees = Object.keys(employeesByDepartment).length
                    ? Object.values(employeesByDepartment).flat()
                    : (Array.isArray(data.employees)
                        ? data.employees.map(emp => typeof emp === 'string' ? emp : (emp.name || emp.employee || emp.label || "")).filter(Boolean)
                        : []);
                empEl.innerHTML = allEmployees.length > 0
                    ? '<option value="">-- เลือกพนักงาน --</option>' + allEmployees.map(name => `<option value="${name}">${name}</option>`).join('')
                    : '<option value="">-- ไม่พบพนักงาน --</option>';
                empEl.disabled = false;
            }
        }

        if (depEl && departments.length === 1) {
            depEl.value = departments[0];
            selectedDepartment = departments[0];
            populateEmployeeList();
        }

        renderActivities(data.recent);
    } catch (e) {
        console.error("Fetch Error:", e);
        if (!departments.length) {
            departments = ['Admin', 'Marketing', 'Graphics'];
        }
        if (depEl) {
            depEl.innerHTML = '<option value="">-- เลือกแผนก --</option>' + departments.map(dep => `<option value="${dep}">${dep}</option>`).join('');
            depEl.disabled = false;
        }
        if (locEl) {
            renderLocationOptions();
            locEl.disabled = true;
        }
        if (empEl) {
            empEl.innerHTML = '<option value="">❌ โหลดไม่สำเร็จ</option>';
            empEl.disabled = true;
        }
    }
}

async function loadEmployeesFromCSV() {
    const gid = await resolvePublishedSheetGid(EMPLOYEE_SHEET_NAME);
    const urls = getEmployeeCsvUrls(gid);
    for (const url of urls) {
        try {
            console.log(`Trying employee CSV URL: ${url}`);
            const res = await fetch(url);
            if (!res.ok) {
                console.warn(`CSV fetch failed for ${url}: ${res.status}`);
                continue;
            }
            const text = await res.text();
            const result = parseEmployeeCsv(text);
            if (result && result.departments.length > 0) {
                console.log('Loaded employee departments from CSV:', result.departments);
                return result;
            }
            console.warn(`CSV parse returned no departments for ${url}.`);
        } catch (err) {
            console.warn(`CSV load failed for ${url}, trying next URL.`, err);
        }
    }
    console.warn("CSV load failed for all candidate URLs, falling back to API employees.");
    return null;
}

async function loadLocationsFromCSV() {
    const gid = await resolvePublishedSheetGid(LOCATION_SHEET_NAME);
    const urls = getLocationCsvUrls(gid);
    for (const url of urls) {
        try {
            console.log(`Trying location CSV URL: ${url}`);
            const res = await fetch(url);
            if (!res.ok) {
                console.warn(`Location CSV fetch failed for ${url}: ${res.status}`);
                continue;
            }
            const text = await res.text();
            const result = parseLocationCsv(text);
            if (result && result.length > 0) {
                console.log('Loaded locations from CSV:', result);
                return result;
            }
            console.warn(`Location CSV parse returned no locations for ${url}.`);
        } catch (err) {
            console.warn(`Location CSV load failed for ${url}, trying next URL.`, err);
        }
    }
    console.warn("Location CSV load failed for all candidate URLs.");
    return [];
}

function parseCsvRow(line) {
    const parts = line.split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/);
    return parts.map(cell => cell.trim().replace(/^\"|\"$/g, '').replace(/\"\"/g, '"'));
}

function parseEmployeeCsv(csvText) {
    const rows = csvText
        .trim()
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .map(parseCsvRow);

    if (rows.length === 0) return null;

    const header = rows[0].map(cell => cell.trim());
    const employeesByDept = {};
    const isWideFormat = header.length > 1;
    const firstHeader = header[0].toLowerCase();
    const secondHeader = header[1] ? header[1].toLowerCase() : '';

    const looksLikeDateOrTimeRow = values => values.some(value => {
        const text = (value || '').toString().trim();
        return /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(text)
            || /\d{1,2}:\d{2}(?::\d{2})?/.test(text)
            || /^\d{1,2}\.\d{1,2}$/.test(text)
            || /^\[?\d+\]?/.test(text);
    });

    if (isWideFormat && looksLikeDateOrTimeRow(header)) {
        console.warn('Employee CSV appears to be the wrong sheet or missing headers:', header);
        return null;
    }

    if (isWideFormat && firstHeader !== 'name' && header.some(h => h)) {
        rows.slice(1).forEach(row => {
            row.forEach((cell, col) => {
                const name = (cell || '').trim();
                const dept = header[col] ? header[col].trim() : `Department ${col + 1}`;
                if (!name) return;
                if (!employeesByDept[dept]) employeesByDept[dept] = [];
                employeesByDept[dept].push(name);
            });
        });
    } else if (header.length >= 2 && firstHeader.includes('name') && secondHeader.includes('department')) {
        rows.slice(1).forEach(row => {
            const name = (row[0] || '').trim();
            const dept = (row[1] || 'อื่นๆ').trim() || 'อื่นๆ';
            if (!name) return;
            if (!employeesByDept[dept]) employeesByDept[dept] = [];
            employeesByDept[dept].push(name);
        });
    } else {
        rows.slice(1).forEach(row => {
            const name = (row[0] || '').trim();
            if (!name) return;
            const dept = 'All';
            if (!employeesByDept[dept]) employeesByDept[dept] = [];
            employeesByDept[dept].push(name);
        });
    }

    const departmentsList = Object.keys(employeesByDept).filter(dep => dep && dep !== 'All');
    const invalidDepartment = dep => /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(dep)
        || /\d{1,2}:\d{2}/.test(dep)
        || /^\[?\d+\]?/.test(dep);
    if (departmentsList.some(invalidDepartment)) {
        console.warn('Employee CSV departments look invalid, rejecting parsed data:', departmentsList);
        return null;
    }
    if (departmentsList.length === 0 && employeesByDept['All']) {
        return { employeesByDepartment: employeesByDept, departments: ['พนักงานทั้งหมด'] };
    }
    return { employeesByDepartment: employeesByDept, departments: departmentsList };
}

function parseLocationCsv(csvText) {
    const rows = csvText
        .trim()
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .map(parseCsvRow);

    if (rows.length === 0) return [];

    let values = rows.slice(1).flat().map(cell => (cell || '').toString().trim()).filter(Boolean);
    if (values.length === 0) {
        values = rows.flat().map(cell => (cell || '').toString().trim()).filter(Boolean);
    }

    return [...new Set(values)];
}

function onDepartmentChange(department) {
    selectedDepartment = department;
    populateEmployeeList();
}

function onEmployeeChange(employee) {
    // Workplace selection is always available.
}

function renderLocationOptions() {
    const locEl = document.getElementById('locList');
    if (!locEl) return;
    if (locations.length === 0) {
        locEl.innerHTML = '<option value="">-- ไม่มีเว็บที่ทำงาน --</option>';
        return;
    }
    locEl.innerHTML = '<option value="">-- เลือกเว็บที่ทำงาน --</option>' + locations.map(l => `<option value="${l}">${l}</option>`).join('');
}

function populateEmployeeList() {
    const empEl = document.getElementById('empList');
    if (!empEl) return;

    if (!selectedDepartment) {
        empEl.innerHTML = '<option value="">-- เลือกแผนกก่อน --</option>';
        empEl.disabled = true;
        return;
    }

    let filtered = [];
    if (employeesByDepartment[selectedDepartment]) {
        filtered = employeesByDepartment[selectedDepartment].slice();
    } else if (employeesData.length > 0 && typeof employeesData[0] === 'object') {
        filtered = employeesData
            .filter(emp => ((emp.department || emp.group || emp.dept || emp.team || emp.section || "").toString().trim().toLowerCase() === selectedDepartment.trim().toLowerCase()))
            .map(emp => emp.name || emp.employee || emp.label || "")
            .filter(Boolean);
    }

    if (filtered.length === 0) {
        empEl.innerHTML = `<option value="">-- ไม่มีพนักงานในแผนก ${selectedDepartment} --</option>`;
    } else {
        empEl.innerHTML = '<option value="">-- เลือกพนักงาน --</option>' + filtered.map(name => `<option value="${name}">${name}</option>`).join('');
    }
    empEl.disabled = false;
}

// --- 2. จัดการกิจกรรมล่าสุด ---
async function loadRecentActivities() {
    const statusEl = document.getElementById('loadingStatus');
    if(statusEl) statusEl.classList.remove('hidden');
    try {
        const res = await fetch(API_URL + "?action=getRecent");
        const data = await res.json();
        renderActivities(data.recent);
    } catch (e) { console.error("Load activities fail"); }
    finally { if(statusEl) statusEl.classList.add('hidden'); }
}

function renderActivities(list) {
    const listEl = document.getElementById('recentActivityList');
    if (!listEl) return;
    if (!list || list.length === 0) {
        listEl.innerHTML = '<div class="p-6 text-center text-slate-400 italic text-xs">ยังไม่มีประวัติวันนี้</div>';
        return;
    }
    listEl.innerHTML = list.map(item => `
        <div class="p-4 flex justify-between items-center bg-white/40 activity-item border-b border-slate-50">
            <div class="flex flex-col">
                <span class="font-black text-slate-700 text-[13px]">${item.name}</span>
                <span class="text-[10px] text-slate-400 font-bold uppercase tracking-tighter">${item.time} | ${item.shift}</span>
                ${item.duration ? `<span class="text-[11px] text-blue-600 font-black italic mt-1 animate-pulse">⏱️ ${item.duration}</span>` : ''}
                <span class="text-[9px] text-slate-400 mt-0.5">${item.note || ''}</span>
            </div>
            <div class="flex flex-col items-end gap-1">
                <span class="px-3 py-1 rounded-full text-[9px] font-black italic uppercase 
                    ${item.type === 'เข้างาน' ? 'bg-emerald-100 text-emerald-600' : 
                      item.type === 'ออกงาน' ? 'bg-rose-100 text-rose-600' : 'bg-blue-100 text-blue-600'}">
                    ${item.type}
                </span>
                <span class="text-[9px] text-slate-400 italic">${item.loc || ''}</span>
            </div>
        </div>
    `).join('');
}

// --- 3. ตรวจสอบวินัยเหล็ก & Cooldown ---
function checkShiftWindow(action) {
    const now = new Date();
    const time = now.getHours() + (now.getMinutes() / 60);
    let start, end;
    if (selectedShiftName === "กะเช้า") {
        if (action === "เข้างาน") { start = 6.0; end = 10.0; } 
        else { start = 18.0; end = 22.0; } 
    } else if (selectedShiftName === "กะดึก") {
        if (action === "เข้างาน") { start = 18.0; end = 22.0; } 
        else { start = 6.0; end = 10.0; } 
    } else return "NO_SHIFT";
    
    return (time < start) ? "BEFORE" : (time > end) ? "AFTER" : "OK";
}

function handleAction(type) {
    if (isProcessing) return;
    const depEl = document.getElementById('depList');
    const department = depEl ? depEl.value : "";
    const name = document.getElementById('empList').value;
    const loc = document.getElementById('locList').value;

    if ((depEl && !department) || !name || !loc || !selectedShiftName) {
        return showModernToast("ข้อมูลไม่ครบ", depEl ? "กรุณาเลือกแผนก พนักงาน เว็บ และกะงานให้ครบค่ะ" : "กรุณาเลือกพนักงาน เว็บ และกะงานให้ครบค่ะ", "⚠️", false);
    }

    const status = checkShiftWindow(type);
    if (status === "BEFORE") return showModernToast("ยังไม่ถึงเวลา", `ช่วง ${type} ยังไม่เปิดค่ะ`, "⏳", false);
    if (status === "AFTER") return showModernToast("เกินเวลา", `เสียใจด้วย! เกินกำหนดแจ้ง ${type} แล้วค่ะ`, "❌", false);
    
    const lastTime = localStorage.getItem(`last_${name}_${type}`);
    if (lastTime) {
        const diff = (new Date() - new Date(lastTime)) / 60000;
        if (diff < COOLDOWN_MINUTES) return showModernToast("บันทึกซ้ำ!", `คุณเพิ่งกดไปเมื่อครู่ รออีก ${Math.ceil(COOLDOWN_MINUTES - diff)} นาที`, "⏳", false);
    }
    
    const timeData = getSmartTimeNote(type, selectedShiftName);
    executeSubmit(name, loc, type, selectedShiftName, timeData.note, true);
}

// --- 4. การคำนวณโน้ตเวลา ---
function getSmartTimeNote(type, shift) {
    const now = new Date(); 
    const cur = (now.getHours() * 60) + now.getMinutes();
    let target = (type === 'เข้างาน') ? (shift === 'กะเช้า' ? 480 : 1200) : (shift === 'กะเช้า' ? 1200 : 480);
    
    let diff = cur - target; 
    if (diff > 720) diff -= 1440; 
    if (diff < -720) diff += 1440;
    
    const label = diff > 0 ? 'ช้า' : 'ก่อน';
    return { note: `${type}${label} ${Math.abs(diff)} นาที` };
}

// --- 5. ส่งข้อมูล ---
async function executeSubmit(name, loc, type, shift, noteValue, saveCool) {
    isProcessing = true;
    document.body.style.opacity = "0.6";
    try {
        const res = await fetch(API_URL, { 
            method: "POST", 
            body: JSON.stringify({ name, location: loc, type, shift, note: noteValue }) 
        });
        const data = await res.json();
        if (data.status === "success") {
            if (saveCool) localStorage.setItem(`last_${name}_${type}`, new Date().toISOString());
            let successMsg = `${type}เรียบร้อย<br><small>${noteValue}</small>`;
            if (data.duration) successMsg += `<br><b class="text-blue-600">⏱️ รวมเวลา: ${data.duration}</b>`;
            if (data.telegram && data.telegram.success === false) {
                successMsg += `<br><small class='text-yellow-600'>บันทึกแล้ว แต่แจ้งเตือนไม่สำเร็จ: ${data.telegram.error || data.telegram.description || "ไม่ทราบสาเหตุ"}</small>`;
                showModernToast("บันทึกแล้ว แต่แจ้งเตือนล้มเหลว", successMsg, "⚠️", false);
            } else {
                showModernToast("สำเร็จ!", successMsg, "✅", true);
            }
        } else {
            const errorMsg = data.message || (data.telegram && data.telegram.error) || "การส่งข้อมูลล้มเหลว";
            showModernToast("ไม่สำเร็จ", `${errorMsg}`, "❌", false);
        }
    } catch (e) {
        showModernToast("Error", "การส่งข้อมูลขัดข้อง กรุณาลองใหม่", "📡", false);
    } finally {
        isProcessing = false;
        document.body.style.opacity = "1";
    }
}

// --- 6. UI Helpers (Toast, Modal, Shift Select, Rules) ---
function selectShift(btn, name) {
    document.querySelectorAll('.shift-btn').forEach(b => b.classList.remove('shift-active'));
    btn.classList.add('shift-active'); 
    selectedShiftName = name;
}

// เพิ่มฟังก์ชันกฎระเบียบตรงนี้ครับ
function showRulePopup() {
    const rules = [
        "1. เข้ามาสายนาทีละ 5.-",
        "2. ลืมแจ้งเข้างาน 400.- /ครั้ง",
        "3. ลืมแจ้งออก 250.- /ครั้ง",
        "4. ลางานครึ่งวันหัก 0.5 แรง/ครั้ง",
        "5. ทำงานอื่นในเวลางานหัก 1,000.- /ครั้ง",
        "------------------------------------",
        "*** กฎระบบ WORK SMART ***",
        "------------------------------------",
        "* ถ้ากดผิดต้องรอ 3 นาที ถึงจะกดซ้ำได้",
        "* เวลาแจ้ง เข้า/ออก : บวกลบ 2 ชม. จากเวลาจริง",
        "* กะเช้า 08:00 - 20:00",
        "* กะดึก 20:00 - 08:00"
    ];
    showModernToast("กฎระเบียบ", `<div class='text-left text-xs bg-slate-50 p-4 rounded-2xl'>${rules.map(r=>`<div>${r}</div>`).join('')}</div>`, "📋", false);
}

function showModernToast(title, msg, icon, auto) {
    const t = document.getElementById('appToast');
    const progress = document.getElementById('toastProgress');
    if(!t) return;
    
    document.getElementById('toastIcon').innerText = icon; 
    document.getElementById('toastTitle').innerText = title; 
    document.getElementById('toastMsg').innerHTML = msg;
    t.classList.remove('hidden');
    
    if (auto) {
        document.getElementById('toastBar').classList.remove('hidden');
        document.getElementById('toastCloseBtn').classList.add('hidden');
        setTimeout(() => { if(progress) progress.style.width = '100%'; }, 50);
        setTimeout(() => location.reload(), 2500);
    } else {
        document.getElementById('toastBar').classList.add('hidden');
        document.getElementById('toastCloseBtn').classList.remove('hidden');
    }
}

function closeToast() { document.getElementById('appToast').classList.add('hidden'); }

// --- 7. ส่วนของการลา (Leave Management) ---
function handleLeave(btn, type) {
    const name = document.getElementById('empList').value;
    if (!name) return showModernToast("ข้อมูลไม่ครบ", "เลือกชื่อก่อนค่ะ", "⚠️", false);
    
    currentLeaveType = type; 
    datesSet1 = []; datesSet2 = []; 
    renderDateTags();
    
    document.getElementById('leaveModalTitle').innerText = "รายการ: " + type;
    const area2 = document.getElementById('date2Area');
    const label1 = document.getElementById('dateLabel1');
    
    if (type.includes('สลับ')) {
        area2.classList.remove('hidden');
        label1.innerText = "วันที่ต้องการหยุด";
    } else {
        area2.classList.add('hidden');
        label1.innerText = "วันที่แจ้งลา (เลือกได้หลายวัน)";
    }
    document.getElementById('leaveModal').classList.remove('hidden');
}

function addDateToList(num) {
    const input = document.getElementById(`dateInput${num}`);
    if (!input || !input.value) return;
    const target = (num === 1) ? datesSet1 : datesSet2;
    if (!target.includes(input.value)) { 
        target.push(input.value); 
        target.sort(); renderDateTags(); 
    }
    input.value = "";
}

function removeDate(num, val) {
    if (num === 1) datesSet1 = datesSet1.filter(d => d !== val); 
    else datesSet2 = datesSet2.filter(d => d !== val);
    renderDateTags();
}

function renderDateTags() {
    document.getElementById('dateListDisplay1').innerHTML = datesSet1.map(d => `
        <span class="date-tag">${d} <button onclick="removeDate(1,'${d}')" class="text-rose-500 font-bold ml-1">×</button></span>
    `).join('');
    document.getElementById('dateListDisplay2').innerHTML = datesSet2.map(d => `
        <span class="date-tag bg-blue-100 text-blue-700 border-blue-200">${d} <button onclick="removeDate(2,'${d}')" class="text-rose-500 font-bold ml-1">×</button></span>
    `).join('');
}

async function confirmLeaveSubmit() {
    if (datesSet1.length === 0) return alert("เลือกวันที่ก่อนค่ะ");
    if (!selectedShiftName) return alert("เลือก กะเช้า หรือ กะดึก ก่อนส่งข้อมูลค่ะ");

    const isSwap = currentLeaveType.includes('สลับ');
    if (isSwap && datesSet2.length === 0) return alert("กรุณาเลือกวันที่มาทำงานแทนด้วยค่ะ");

    const note = document.getElementById('leaveNote').value.trim();
    let finalNote = `[${currentLeaveType}] หยุด: ${datesSet1.join(', ')}`;
    if (isSwap) finalNote += ` | แทน: ${datesSet2.join(', ')}`;
    if (note) finalNote += ` (หมายเหตุ: ${note})`;

    document.getElementById('leaveModal').classList.add('hidden');
    executeSubmit(document.getElementById('empList').value, document.getElementById('locList').value || "-", currentLeaveType, selectedShiftName, finalNote, false);
}

function closeLeaveModal() { document.getElementById('leaveModal').classList.add('hidden'); }