// --- ⚙️ ตั้งค่าพื้นฐาน ---
const SPREADSHEET_ID = "1AZpO9_zIn_L__rP0AcYHemx0xlkoHgcLsf0d4lu76HI";
const SHEET_EMP = "พนักงาน";   
const SHEET_LOC = "ที่ทำงาน";  
const SHEET_CHECKIN = "CheckIn";
const SHEET_RULES = "กฎระเบียบ"; 

// ตั้งค่า Telegram
const TELEGRAM_TOKEN = "8706607367:AAG1O7QXXj9xKX0Lf7jRgnGKkCAf7-7j4So"; 
const TELEGRAM_CHAT_ID = "-5251625156"; 

// --- 🔵 ฟังก์ชันดึงข้อมูล (GET) ---
function doGet(e) {
  try {
    const action = (e.parameter.action || "").toString();
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheetCheckIn = ss.getSheetByName(SHEET_CHECKIN);

    if (action === "getData" || action === "getRecent") {
      const empSheet = ss.getSheetByName(SHEET_EMP);
      const locSheet = ss.getSheetByName(SHEET_LOC);
      const employees = empSheet ? empSheet.getRange("A2:A" + empSheet.getLastRow()).getValues().flat().filter(String) : [];
      const locations = locSheet ? locSheet.getRange("A2:A" + locSheet.getLastRow()).getValues().flat().filter(String) : [];

      let recent = [];
      if (sheetCheckIn && sheetCheckIn.getLastRow() > 1) {
        const rows = sheetCheckIn.getDataRange().getValues();
        recent = rows.slice(1).reverse().slice(0, 5).map(r => {
          const timestamp = r[0];
          const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
          return {
            time: isValidDate(date) ? Utilities.formatDate(date, "GMT+7", "HH:mm น.") : "--:--",
            name: r[1] || "",
            loc: r[2] || "",
            type: r[3] || "",
            shift: r[4] || "-",
            note: r[5] || "",
            duration: r[6] || ""
          };
        });
      }

      return resJson({ 
        employees: employees, 
        locations: locations, 
        recent: recent
      });
    }

    if (action === "getIndividual" || action === "getUserHistory") {
      const targetName = (e.parameter.name || "").toString();
      if (!sheetCheckIn || !targetName) return resJson({ history: [] });
      const rows = sheetCheckIn.getDataRange().getValues();
      rows.shift(); 
      const history = rows.filter(row => row[1] == targetName)
        .map(row => {
          const timestamp = row[0];
          const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
          return {
            date: isValidDate(date) ? Utilities.formatDate(date, "GMT+7", "dd/MM/yy") : "",
            time: isValidDate(date) ? Utilities.formatDate(date, "GMT+7", "HH:mm") : "",
            name: row[1] || "",
            location: row[2] || "",
            type: row[3] || "",
            shift: row[4] || "",
            note: row[5] || "",
            duration: row[6] || ""
          };
        }).reverse();
      return resJson({ history: history });
    }

    return resJson({ error: "Invalid action" });
  } catch(err) { 
    return resJson({ error: err.toString() }); 
  }
}

// --- 🟢 ฟังก์ชันบันทึกข้อมูล (POST) ---
function doPost(e) {
  try {
    const payload = e.postData && e.postData.contents ? e.postData.contents : "{}";
    const data = JSON.parse(payload);

    if (!data.name || !data.type) {
      return resJson({ status: "error", message: "Missing name or type" });
    }

    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ss.getSheetByName(SHEET_CHECKIN);
    if (!sheet) {
      return resJson({ status: "error", message: "CheckIn sheet not found" });
    }

    const now = new Date(); 
    let workDuration = ""; 

    if (data.type === "ออกงาน") {
      const rows = sheet.getDataRange().getValues();
      for (let i = rows.length - 1; i >= 1; i--) {
        if (rows[i][1] === data.name && rows[i][3] === "เข้างาน") {
          const lastInTime = rows[i][0] instanceof Date ? rows[i][0] : new Date(rows[i][0]);
          if (isValidDate(lastInTime)) {
            const diffMs = now - lastInTime;
            const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
            const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
            workDuration = diffHrs + " ชม. " + diffMins + " นาที";
          }
          break;
        }
      }
    }

    sheet.appendRow([
      now, 
      data.name, 
      data.location || "-", 
      data.type, 
      data.shift || "-", 
      data.note || "-", 
      workDuration
    ]);
    
    const telegramResult = sendTelegram(data, now, workDuration);
    
    return resJson({ status: "success", duration: workDuration, telegram: telegramResult });
  } catch (err) { 
    return resJson({ status: "error", message: err.toString() }); 
  }
}

// --- 🛠️ ฟังก์ชันส่ง Telegram ---
function sendTelegram(data, time, duration) {
  if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) {
    return { success: false, error: "Telegram token or chat ID is not configured" };
  }
  const timeStr = Utilities.formatDate(time, "GMT+7", "HH:mm น.");
  const dateStr = Utilities.formatDate(time, "GMT+7", "dd/MM/yyyy");
  const safeName = escapeMarkdown(data.name || "-");
  const safeLocation = escapeMarkdown(data.location || "-");
  const safeShift = escapeMarkdown(data.shift || "-");
  const safeType = escapeMarkdown(data.type || "-");
  const safeNote = data.note && data.note !== "-" ? escapeMarkdown(data.note) : "";

  let msg = `🔔 *แจ้งเตือนระบบ WORK SMART*\n`;
  msg += `────────────────\n`;
  msg += `👤 *พนักงาน:* ${safeName}\n`;
  msg += `🌐 *เว็น:* ${safeLocation}\n`;
  msg += `🚀 *กะทำงาน:* ${safeShift}\n`;
  msg += `♻️ *ประเภท:* ${safeType}\n`;
  msg += `⏰ *เวลากดแจ้ง:* ${timeStr} (${dateStr})\n`;

  if (duration) {
    msg += `⏳ *วันนี้ทำงานไป:* ${escapeMarkdown(duration)}\n`;
  }
  if (safeNote) {
    msg += `────────────────\n`;
    msg += `✅ *รายละเอียด:* ${safeNote}`;
  }

  const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`;
  try {
    const response = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: msg,
        parse_mode: "HTML",
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
    const status = response.getResponseCode();
    const body = response.getContentText();
    const result = JSON.parse(body || "{}");
    if (status !== 200 || result.ok !== true) {
      console.error("Telegram send failed", status, body);
      return { success: false, status: status, body: body, error: result.description || "Telegram API returned an error" };
    }
    return { success: true, status: status, body: body };
  } catch (e) {
    console.error("Telegram Error: " + e.toString());
    return { success: false, error: e.toString() };
  }
}

function isValidDate(date) {
  return date instanceof Date && !isNaN(date.getTime());
}

function escapeMarkdown(text) {
  return text.toString().replace(/[\\_\*\[\]\(\)~`>#+\-=|{}\.!]/g, "\\$&");
}

function resJson(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
