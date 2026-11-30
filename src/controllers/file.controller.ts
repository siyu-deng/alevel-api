import { Request, Response } from 'express';
import { FileService } from '../services/file.service';
import { OssService } from '../services';
import * as fs from 'fs';
import * as path from 'path';
import * as multer from 'multer';

const fileService = new FileService();
const ossService = new OssService();

// 配置临时文件存储
const upload = multer({ dest: 'temp/' });

export const fileController = {
    async uploadFile(req: Request, res: Response) {
        try {
            const { parentId } = req.body;
            const file = req.file;
            const ownerId = 1; // 临时固定用户ID，实际应从token中获取

            // 上传到OSS
            const ossUrl = await ossService.uploadFile(file.path, file.originalname);

            // 保存到数据库
            const fileInfo = await fileService.createFileRecord({
                name: file.originalname,
                type: 'file',
                mime_type: file.mimetype,
                size: file.size,
                oss_url: ossUrl,
                parent_id: parentId ? Number(parentId) : null,
                owner_id: ownerId,
                sort_index: 0
            });

            // 删除临时文件
            fs.unlinkSync(file.path);

            res.json({
                success: true,
                data: fileInfo
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                message: error.message
            });
        }
    },

    async createFolder(req: Request, res: Response) {
        try {
            const { name, parentId } = req.body;
            const ownerId = 1; // 临时固定用户ID

            const folder = await fileService.createFolder(name, parentId, ownerId);

            res.json({
                success: true,
                data: folder
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                message: error.message
            });
        }
    },

    // 其他控制器方法...
}; 