import { pool } from '../utils/mysql';
import { FileInfo, SearchResult } from '../types/file';
import { OssService } from './oss.service';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { CacheService } from './cache.service';

// 移到类外部定义接口
interface SortItem {
    id: number;
    sortIndex: number;
}

export class FileService {
    private ossService: OssService;
    private cacheService: CacheService;
    private static CACHE_KEY = 'fileTree';
    private static CACHE_TTL = 300000; // 5分钟
    private currentFileTree: FileInfo[] = []; // 添加一个变量存储当前文件树

    constructor() {
        this.ossService = new OssService();
        this.cacheService = CacheService.getInstance();
        // 立即初始化文件树
        this.initFileTree();
        // 启动定时更新
        this.startAutoUpdate();
    }

    // 初始化文件树
    private async initFileTree() {
        try {
            const fileTree = await this.fetchFileTree();
            this.currentFileTree = fileTree;
            this.cacheService.set(FileService.CACHE_KEY, fileTree);
            
            // 使用更清晰的格式打印文件树
            console.log('----------------------------------------');
            console.log(JSON.stringify(fileTree, null, 2));
            console.log('----------------------------------------');
        } catch (error) {
        }
    }

    private async startAutoUpdate() {
        setInterval(async () => {
            try {
                const fileTree = await this.fetchFileTree();
                this.currentFileTree = fileTree;
                this.cacheService.set(FileService.CACHE_KEY, fileTree);

                // 使用更清晰的格式打印文件树
                console.log('----------------------------------------');
                console.log(JSON.stringify(fileTree, null, 2));
                console.log('----------------------------------------');
            } catch (error) {
            }
        }, FileService.CACHE_TTL);
    }

    // 获取当前文件树
    getCurrentFileTree(): FileInfo[] {
        return this.currentFileTree;
    }

    async createFileRecord(file: FileInfo): Promise<FileInfo> {
        try {
            const [result] = await pool.execute<ResultSetHeader>(
                'INSERT INTO files (name, type, mime_type, size, oss_url, parent_id, owner_id, sort_index, icon_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [file.name, file.type, file.mime_type, file.size, file.oss_url, file.parent_id, file.owner_id, file.sort_index, file.icon_url]
            );

            // 获取新创建的记录完整信息
            const [rows] = await pool.execute<RowDataPacket[]>(
                'SELECT * FROM files WHERE id = ?',
                [result.insertId]
            );

            // 获取路径信息
            const { path, level } = await this.getPathInfo(result.insertId);

            const fileInfo = {
                ...(rows[0] as FileInfo),
                path,
                level
            };

            // 更新缓存
            await this.updateFileTreeCache();

            return fileInfo;
        } catch (error) {
            throw error;
        }
    }

    async createFolder(name: string, parentId: number | null, ownerId: number): Promise<FileInfo> {
        try {
            
            // 检查父文件夹是否存在（如果指定了父文件夹）
            if (parentId !== null) {
                const [parent] = await pool.execute<RowDataPacket[]>(
                    'SELECT * FROM files WHERE id = ? AND type = "folder"',
                    [parentId]
                );
                
                if (!parent[0]) {
                    throw new Error('父文件夹不存在');
                }
            }

            // 检查同一目录下是否有同名文件夹
            const [existing] = await pool.execute<RowDataPacket[]>(
                'SELECT * FROM files WHERE parent_id = ? AND name = ? AND type = "folder"',
                [parentId, name]
            );

            if (existing[0]) {
                throw new Error('同一目录下已存在同名文件夹');
            }

            // 获取当前目录下的最大排序索引
            const [maxSort] = await pool.execute<RowDataPacket[]>(
                'SELECT MAX(sort_index) as maxSort FROM files WHERE parent_id = ?',
                [parentId]
            );
            const sortIndex = (maxSort[0]?.maxSort || 0) + 1;

            // 创建文件夹记录
            const folder = await this.createFileRecord({
                name,
                type: 'folder',
                parent_id: parentId,
                owner_id: ownerId,
                sort_index: sortIndex,
                mime_type: 'folder',
                size: 0,
                oss_url: null,
                icon_url: null  // 添加icon_url字段
            });

            // 获取完整的文件夹信息，包括路径
            const { path, level } = await this.getPathInfo(folder.id);

            const fullFolderInfo = {
                ...folder,
                path,
                level,
                children: []
            };

            return fullFolderInfo;
        } catch (error) {
            throw error;
        }
    }

    async deleteFile(fileId: number, ownerId: number): Promise<void> {
        try {
            const [file] = await pool.execute<RowDataPacket[]>(
                'SELECT * FROM files WHERE id = ? AND owner_id = ?',
                [fileId, ownerId]
            );

            if (file[0]?.oss_url) {
                await this.ossService.deleteFile(file[0].oss_url);
            }

            await pool.execute(
                'DELETE FROM files WHERE id = ? AND owner_id = ?',
                [fileId, ownerId]
            );

            // 更新缓存
            await this.updateFileTreeCache();
        } catch (error) {
            throw error;
        }
    }

    async list(parentId: number | null, ownerId: number): Promise<FileInfo[]> {
        const [rows] = await pool.execute<RowDataPacket[]>(
            'SELECT * FROM files WHERE parent_id = ? AND owner_id = ? ORDER BY type DESC, sort_index ASC',
            [parentId, ownerId]
        );
        return rows as FileInfo[];
    }

    async search(keyword: string, ownerId: number): Promise<SearchResult[]> {
        const [rows] = await pool.execute<RowDataPacket[]>(
            'SELECT *, CONCAT("/", name) as path FROM files WHERE owner_id = ? AND name LIKE ? ORDER BY type DESC, name ASC',
            [ownerId, `%${keyword}%`]
        );
        return rows as SearchResult[];
    }

    async move(fileId: number, newParentId: number | null, ownerId: number): Promise<void> {
        await pool.execute(
            'UPDATE files SET parent_id = ? WHERE id = ? AND owner_id = ?',
            [newParentId, fileId, ownerId]
        );
    }

    async rename(fileId: number, newName: string, ownerId: number): Promise<void> {
        // 检查同级目录下是否有同名文件/文件夹
        const [file] = await pool.execute<RowDataPacket[]>(
            'SELECT parent_id, type FROM files WHERE id = ? AND owner_id = ?',
            [fileId, ownerId]
        );

        if (!file[0]) {
            throw new Error('文件或文件夹不存在');
        }

        const [existing] = await pool.execute<RowDataPacket[]>(
            'SELECT * FROM files WHERE parent_id = ? AND name = ? AND id != ? AND owner_id = ?',
            [file[0].parent_id, newName, fileId, ownerId]
        );

        if (existing[0]) {
            throw new Error('同一目录下已存在同名文件或文件夹');
        }

        await pool.execute(
            'UPDATE files SET name = ? WHERE id = ? AND owner_id = ?',
            [newName, fileId, ownerId]
        );
    }

    async updateSort(fileId: number, newIndex: number, ownerId: number, parentId: number | null): Promise<void> {
        // 验证文件是否存在且属于该用户
        const [file] = await pool.execute<RowDataPacket[]>(
            'SELECT * FROM files WHERE id = ? AND owner_id = ?',
            [fileId, ownerId]
        );

        if (!file[0]) {
            throw new Error('文件或文件夹不存在');
        }

        // 验证是否在同一目录下
        if (file[0].parent_id !== parentId) {
            throw new Error('只能在同一目录下排序');
        }

        // 更新排序索引
        await pool.execute(
            'UPDATE files SET sort_index = ? WHERE id = ? AND owner_id = ?',
            [newIndex, fileId, ownerId]
        );
    }

    async getPathInfo(fileId: number): Promise<{ path: string; level: number }> {
        const paths: string[] = [];
        let level = 0;
        let currentId = fileId;

        while (currentId) {
            const [rows] = await pool.execute<RowDataPacket[]>(
                'SELECT id, name, parent_id FROM files WHERE id = ?',
                [currentId]
            );

            if (!rows[0]) break;

            paths.unshift(rows[0].name);
            currentId = rows[0].parent_id;
            level++;
        }

        return {
            path: '/' + paths.join('/'),
            level: level - 1  // 根目录为0级
        };
    }

    async getTreeStructureWithPath(parentId: number | null = null, ownerId: number): Promise<FileInfo[]> {
        try {
            const [items] = await pool.execute<RowDataPacket[]>(
                `SELECT * FROM files 
                WHERE owner_id = ? AND (parent_id ${parentId === null ? 'IS NULL' : '= ?'})
                ORDER BY type DESC, sort_index ASC, id ASC`,
                parentId === null ? [ownerId] : [ownerId, parentId]
            );


            // 递归获取每个文件夹的子项，并添加路径信息
            const result = await Promise.all(
                (items as FileInfo[]).map(async (item) => {
                    try {
                        const { path, level } = await this.getPathInfo(item.id);
                        
                        if (item.type === 'folder') {
                            const children = await this.getTreeStructureWithPath(item.id, ownerId);
                            return {
                                ...item,
                                path,
                                level,
                                children
                            };
                        }
                        return {
                            ...item,
                            path,
                            level
                        };
                    } catch (error) {
                        throw error;
                    }
                })
            );

            return result;
        } catch (error) {
            throw error;
        }
    }

    async deleteFolder(folderId: number, ownerId: number): Promise<void> {
        try {
            // 递归删除文件夹及其内容
            const [items] = await pool.execute<RowDataPacket[]>(
                'SELECT * FROM files WHERE parent_id = ? AND owner_id = ?',
                [folderId, ownerId]
            );

            // 递归删除子项
            for (const item of items) {
                if (item.type === 'folder') {
                    await this.deleteFolder(item.id, ownerId);
                } else {
                    await this.deleteFile(item.id, ownerId);
                }
            }

            // 删除文件夹本身
            await pool.execute(
                'DELETE FROM files WHERE id = ? AND owner_id = ?',
                [folderId, ownerId]
            );

            // 更新缓存
            await this.updateFileTreeCache();
        } catch (error) {
            throw error;
        }
    }

    // 添加新的批量排序方法
    async updateBatchSort(items: SortItem[], parentId: number | null, ownerId: number): Promise<void> {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            // 验证所有文件都存在且属于同一目录
            for (const item of items) {
                const [file] = await connection.execute<RowDataPacket[]>(
                    'SELECT * FROM files WHERE id = ? AND owner_id = ? AND parent_id <=> ?',
                    [item.id, ownerId, parentId]
                );

                if (!file[0]) {
                    throw new Error(`文件ID ${item.id} 不存在或不在指定目录下`);
                }
            }

            // 批量更新排序
            for (const item of items) {
                await connection.execute(
                    'UPDATE files SET sort_index = ? WHERE id = ? AND owner_id = ?',
                    [item.sortIndex, item.id, ownerId]
                );
            }

            await connection.commit();
            
            // 更新缓存
            await this.updateFileTreeCache();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    // 获取文件树（带缓存）
    async getFileTree(parentId?: number): Promise<FileInfo[]> {
        try {
            // 优先返回内存中的数据
            if (this.currentFileTree.length > 0) {
                return this.currentFileTree;
            }

            // 如果内存中没有，尝试从缓存获取
            const cached = this.cacheService.get(FileService.CACHE_KEY);
            if (cached && !this.cacheService.isExpired(FileService.CACHE_KEY)) {
                this.currentFileTree = cached; // 更新内存数据
                return cached;
            }

            // 缓存不存在或已过期，重新获取
            const fileTree = await this.fetchFileTree(parentId);
            
            // 更新缓存和内存数据
            this.currentFileTree = fileTree;
            this.cacheService.set(FileService.CACHE_KEY, fileTree);
            
            return fileTree;
        } catch (error) {
            throw error;
        }
    }

    // 实际获取文件树的方法
    private async fetchFileTree(parentId?: number): Promise<FileInfo[]> {
        try {
            const [rows] = await pool.execute<RowDataPacket[]>(
                `SELECT 
                    id, name, type, mime_type, size, oss_url, parent_id,
                    sort_index, created_at, updated_at, icon_url
                FROM files 
                WHERE parent_id ${parentId ? '= ?' : 'IS NULL'}
                ORDER BY type DESC, sort_index ASC, name ASC`,
                parentId ? [parentId] : []
            );

            const files = rows as FileInfo[];
            
            // 递归获取子文件
            for (const file of files) {
                if (file.type === 'folder') {
                    file.children = await this.fetchFileTree(file.id);
                }
            }

            return files;
        } catch (error) {
            throw error;
        }
    }

    // 获取文件列表
    async listFiles(parentId?: number): Promise<FileInfo[]> {
        try {
            const [rows] = await pool.execute<RowDataPacket[]>(
                `SELECT 
                    id, 
                    name, 
                    type, 
                    mime_type, 
                    size, 
                    oss_url, 
                    parent_id,
                    sort_index,
                    created_at,
                    updated_at
                FROM files 
                WHERE parent_id ${parentId ? '= ?' : 'IS NULL'}
                ORDER BY type DESC, sort_index ASC, name ASC`,
                parentId ? [parentId] : []
            );

            return rows as FileInfo[];
        } catch (error) {
            throw error;
        }
    }

    // 更新文件树缓存
    private async updateFileTreeCache(): Promise<void> {
        try {
            const fileTree = await this.fetchFileTree();
            this.currentFileTree = fileTree;
            this.cacheService.set(FileService.CACHE_KEY, fileTree);
            
            // 使用更清晰的格式打印文件树
            console.log('----------------------------------------');
            console.log(JSON.stringify(fileTree, null, 2));
            console.log('----------------------------------------');
        } catch (error) {
        }
    }

    async updateIconUrl(fileId: number, iconUrl: string | null): Promise<void> {
        try {
            // 验证文件是否存在
            const [file] = await pool.execute<RowDataPacket[]>(
                'SELECT * FROM files WHERE id = ?',
                [fileId]
            );

            if (!file[0]) {
                throw new Error('文件或文件夹不存在');
            }

            // 确保iconUrl不是undefined
            const actualIconUrl = iconUrl === undefined ? null : iconUrl;

            // 更新icon_url
            await pool.execute(
                'UPDATE files SET icon_url = ? WHERE id = ?',
                [actualIconUrl, fileId]
            );

            // 清空缓存的文件树，这样下次获取时会从数据库重新获取
            this.currentFileTree = [];
            this.cacheService.set(FileService.CACHE_KEY, null);
        } catch (error) {
            throw error;
        }
    }
}
