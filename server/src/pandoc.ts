import { spawn } from "node:child_process";

export function convertDocxToMd(inputPath: string, outputPath: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn("pandoc", [inputPath, "-t", "gfm", "-o", outputPath], {
      stdio: "pipe"
    });

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      reject(error);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`pandoc failed with code ${code}: ${stderr}`));
      }
    });
  });
}