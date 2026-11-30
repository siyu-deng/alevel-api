export interface FileInfo {
    id?: number;
    name: string;
    type: 'file' | 'folder';
    mime_type?: string;
    size?: number;
    oss_url?: string;
    parent_id: number | null;
    owner_id: number;
    sort_index: number;
    created_at?: Date;
    updated_at?: Date;
    path?: string;
    level?: number;
    children?: FileInfo[];
    icon_url?: string | null;
}

export interface SearchResult extends FileInfo {
    path: string;  // 完整路径
} 