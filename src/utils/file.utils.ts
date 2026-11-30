import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';

const writeFileAsync = promisify(fs.writeFile);
const unlinkAsync = promisify(fs.unlink);

export async function saveTempFile(file: Express.Multer.File): Promise<string> {
    try {
        const tempDir = path.join(process.cwd(), 'temp');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }
        
        const tempPath = path.join(tempDir, `${Date.now()}-${file.originalname}`);
        const fileData = fs.readFileSync(file.path);
        await writeFileAsync(tempPath, fileData);
        return tempPath;
    } catch (error) {
        throw error;
    }
}

export async function deleteTempFile(tempPath: string): Promise<void> {
    try {
        if (fs.existsSync(tempPath)) {
            await unlinkAsync(tempPath);
        }
    } catch (error) {
        throw error;
    }
} 