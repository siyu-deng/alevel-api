import * as OSS from 'ali-oss';
import * as fs from 'fs';
import { ossConfig } from '../config/oss.config';

export class OssService {
    private client: OSS;
    private ossConfig = ossConfig;

    constructor() {
        this.client = new OSS({
            region: 'oss-cn-beijing',  // 修改为北京区域
            accessKeyId: ossConfig.accessKeyId,
            accessKeySecret: ossConfig.accessKeySecret,
            bucket: ossConfig.bucket,
            internal: false,  // 使用外网访问
            secure: true,    // 使用 HTTPS
            timeout: 120000,  // 增加到 120 秒
            endpoint: 'oss-cn-beijing.aliyuncs.com',  // 修改为北京的 endpoint
            cname: false     // 不使用自定义域名
        });
    }

    async uploadFile(filePath: string, fileName: string): Promise<string> {
        try {
            const startTime = Date.now();

            let ossUrl;
            const fileSize = (await fs.promises.stat(filePath)).size;
            
            // 如果文件大于 5MB，使用分片上传
            if (fileSize > 5 * 1024 * 1024) {
                ossUrl = await this.multipartUpload(filePath, fileName);
            } else {
                // 小文件使用普通上传
                const fileStream = fs.createReadStream(filePath);
                const objectName = `uploads/${fileName}`;
                const result = await this.client.putStream(objectName, fileStream);
                ossUrl = `https://${ossConfig.bucket}.oss-cn-beijing.aliyuncs.com/${objectName}`;
            }

            const endTime = Date.now();

            return ossUrl;
        } catch (error) {
            throw new Error(`上传文件到OSS失败: ${error.message}`);
        }
    }

    // 分片上传方法
    private async multipartUpload(filePath: string, fileName: string): Promise<string> {
        const objectName = `uploads/${fileName}`;
        try {
            
            const result = await this.client.multipartUpload(objectName, filePath, {
                progress: (p, checkpoint) => {
                    // 可以记录断点，用于断点续传
                },
                parallel: 4,  // 并发上传分片数
                partSize: 1024 * 1024,  // 分片大小 1MB
            });

            return `https://${ossConfig.bucket}.oss-cn-beijing.aliyuncs.com/${objectName}`;
        } catch (error) {
            throw error;
        }
    }

    async deleteFile(ossUrl: string): Promise<void> {
        try {
            const objectName = new URL(ossUrl).pathname.slice(1);
            await this.client.delete(objectName);
        } catch (error) {
            throw new Error(`Failed to delete file from OSS: ${error.message}`);
        }
    }

    // 上传文件 Buffer
    async uploadBuffer(buffer: Buffer, fileName: string): Promise<string> {
        try {
            // 上传文件到OSS
            const objectName = `uploads/${fileName}`;
            await this.client.put(objectName, buffer);

            // 返回可访问的URL
            return `https://${this.ossConfig.bucket}.oss-cn-beijing.aliyuncs.com/${objectName}`;
        } catch (error) {
            throw new Error('上传文件失败');
        }
    }
}

export default OssService; 