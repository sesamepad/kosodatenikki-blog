import fs from "fs/promises";
import path from "path";

export async function writeDataJson(
  fileName: string,
  data: unknown,
  label: string
): Promise<void> {
  const jsonData = JSON.stringify(data, null, 2);
  const filePath = path.join(__dirname, "../../data", fileName);

  try {
    await fs.writeFile(filePath, jsonData, "utf-8");
    console.log(`✅ ${label} を出力しました`);
  } catch (err) {
    console.error(`❌ ${label} の出力に失敗しました`, err);
  }
}
