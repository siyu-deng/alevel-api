// 用户表
const user = `
CREATE TABLE IF NOT EXISTS users (
    id INT NOT NULL AUTO_INCREMENT,
    username VARCHAR(50) NOT NULL COMMENT '用户名',
    openid VARCHAR(50) DEFAULT NULL COMMENT '微信openid',
    avatar VARCHAR(255) DEFAULT NULL COMMENT '用户头像',
    phone VARCHAR(20) DEFAULT NULL COMMENT '手机号',
    isVip BOOLEAN DEFAULT false COMMENT '是否是VIP',
    is_registered BOOLEAN DEFAULT false COMMENT '是否已注册',
    time VARCHAR(50) COMMENT '注册时间',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_openid (openid),
    UNIQUE KEY uk_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户表';
`;

// 文件表
const files = `
CREATE TABLE IF NOT EXISTS files (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL COMMENT '文件名',
    type ENUM('file', 'folder') NOT NULL COMMENT '类型',
    mime_type VARCHAR(100) COMMENT '文件MIME类型',
    size BIGINT COMMENT '文件大小',
    oss_url VARCHAR(500) COMMENT 'OSS存储路径',
    icon_url VARCHAR(500) COMMENT '图标URL',
    parent_id INT COMMENT '父文件夹ID',
    owner_id INT COMMENT '所有者ID（预留字段）',
    sort_index INT DEFAULT 0 COMMENT '排序索引',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    FOREIGN KEY (parent_id) REFERENCES files(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文件表';
`;

// 用户反馈表
const feedback = `
CREATE TABLE IF NOT EXISTS feedback (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL COMMENT '用户ID',
    content TEXT NOT NULL COMMENT '反馈内容',
    status ENUM('pending', 'processing', 'completed') DEFAULT 'pending' COMMENT '处理状态',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户反馈表';
`;

// 导出默认对象
export default {
    user,
    files,
    feedback
}; 