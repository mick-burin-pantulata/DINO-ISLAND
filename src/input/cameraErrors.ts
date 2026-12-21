/** แปลง error ของกล้อง/MediaPipe เป็นข้อความภาษาไทยที่อ่านเข้าใจ */
export function cameraErrorText(e: unknown, step = ""): string {
  const name = (e as { name?: string })?.name ?? "";
  const msg = e instanceof Error ? e.message : String(e);
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "เบราว์เซอร์ไม่ได้รับอนุญาตให้ใช้กล้อง — กดไอคอนกล้อง/แม่กุญแจที่แถบที่อยู่ แล้วเลือก Allow จากนั้นกดปุ่มกล้องอีกครั้ง";
    case "NotFoundError":
    case "OverconstrainedError":
      return "ไม่พบกล้องในเครื่องนี้";
    case "NotReadableError":
    case "AbortError":
      return "กล้องถูกโปรแกรมอื่นใช้อยู่ (เช่น แท็บอื่น, Zoom, Teams, แอป Camera) — ปิดโปรแกรมนั้นแล้วกดปุ่มกล้องอีกครั้ง";
  }
  if (step && step !== "camera") return `เปิดกล้องได้ แต่โหลดโมเดลตรวจจับไม่สำเร็จ (${step}): ${msg}`;
  return `เปิดกล้องไม่ได้: ${name ? name + " " : ""}${msg}`;
}
