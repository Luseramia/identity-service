const labels: Record<string, string> = {
  openid: "ยืนยันตัวตน", profile: "โปรไฟล์ของฉัน",
  "finance:read": "การเงิน · อ่าน", "finance:write": "การเงิน · แก้ไข",
  "documents:read": "เอกสาร · อ่าน", "documents:write": "เอกสาร · แก้ไข",
  "market:read": "ตลาด · อ่าน", "market:write": "ตลาด · แก้ไข",
};
export const permissionLabel = (scope: string) => labels[scope] ?? scope;
