-- 添加icon_url字段到files表
ALTER TABLE files ADD COLUMN icon_url VARCHAR(500) COMMENT '图标URL' AFTER oss_url; 