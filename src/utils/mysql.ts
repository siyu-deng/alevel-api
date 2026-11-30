import * as mysql from "mysql2/promise";
import config from "../config";

/** 创建连接池而不是单个连接 */
export const pool = mysql.createPool({
  host: config.mysql.host,
  user: config.mysql.user,
  password: config.mysql.password,
  database: config.mysql.database,
  port: config.mysql.port,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// 初始化时测试连接
async function testConnection() {
  try {
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();
  } catch (err) {
  }
}

// 立即执行一次连接测试
testConnection();

export async function queryTable(sql: string): Promise<void> {
  try {
    console.log('正在执行SQL:', sql);  // 添加日志
    const [result] = await pool.execute(sql);
    console.log('SQL执行结果:', result);  // 添加日志
  } catch (error) {
    console.error('创建表失败:', error);  // 添加错误日志
    throw error;
  }
}

// 删除表
export async function dropTable(tableName: string): Promise<void> {
  try {
    console.log(`正在删除表: ${tableName}`);
    await pool.execute(`DROP TABLE IF EXISTS ${tableName}`);
  } catch (error) {
    throw error;
  }
}

// 检查表是否存在
async function checkTableExists(tableName: string): Promise<boolean> {
  try {
    const [rows] = await pool.execute(
      'SELECT 1 FROM information_schema.tables WHERE table_schema = ? AND table_name = ?',
      [config.mysql.database, tableName]
    );
    return Array.isArray(rows) && rows.length > 0;
  } catch (error) {
    throw error;
  }
}

// 初始化数据库
export async function initDatabase(): Promise<void> {
  try {
    const mysql = require('../models/mysql').default;

    // 1. 先删除 files 表（因为它可能有外键约束）
    // Logger.info('删除旧的 files 表...');
    // await dropTable('files');

    // // 2. 重新创建 files 表
    // Logger.info('创建新的 files 表...');
    // await queryTable(mysql.files);

    // Logger.info('files 表重置完成');

  } catch (error) {
    throw error;
  }
}

export default pool;
