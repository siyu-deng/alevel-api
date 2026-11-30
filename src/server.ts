import app from "./app";
// import * as open from "open";
import config from "./config";
import * as dayjs from "dayjs";
import * as multer from "multer";
import mysql from "./models/mysql";
import { queryTable, pool, initDatabase } from "./utils/mysql";
import express from 'express';
import {
  login,
  register,
  updateList,
  deleteList,
  searchPage,
  searchVague,
  upload,
  captcha,
  handleFileUpload,
  handleCreateFolder,
  handleListFiles,
  getFileTree,
  handleRename,
  handleDelete,
  handleBatchFileUpload,
  handleBatchDelete,
  handleSort,
  handleAvatarUpload,
  handleGetWxacode,
  handleWxGetOpenId,
  handleSendSubscribeMessage,
  handleWxRegister,
  handleWxAvatarUpload,
  handleUpdateProfile,
  handleSubmitFeedback,
  handleOssUpload,
  handleUpdateIcon
} from "./router/http";
import * as path from 'path';
const expressSwagger = require("express-swagger-generator")(app);
expressSwagger(config.options);
import { createServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { CacheService } from './services/cache.service';
import { authMiddleware } from './middleware/auth';

const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: "*",  // 允许所有来源，生产环境应该限制
    methods: ["GET", "POST"]
  }
});

// WebSocket 连接处理
io.on('connection', (socket) => {
    // 订阅文件树更新
    const cacheService = CacheService.getInstance();
    const updateCallback = (fileTree) => {
        socket.emit('fileTreeUpdate', fileTree);
    };
    
    cacheService.subscribe('fileTree', updateCallback);

    // 断开连接时取消订阅
    socket.on('disconnect', () => {
        cacheService.unsubscribe('fileTree', updateCallback);
    });
});

// 确保在服务器启动时初始化数据库
async function startServer() {
  try {
    // 初始化数据库
    await initDatabase();
    console.log('数据库初始化成功');

    // 启动服务器
    httpServer.listen(config.port, "127.0.0.1", () => {
      console.log(`
      ################################################
      🛡️  服务器启动成功: http://localhost:${config.port} 🛡️
      ################################################
    `);
    }).on("error", (err) => {
      console.error('服务器启动失败:', err);
      process.exit(1);
    });
  } catch (error) {
    console.error('服务器启动失败:', error);
    process.exit(1);
  }
}

// 启动服务器
startServer();

app.post("/api/login", (req, res) => {
  login(req, res);
});

app.post("/register", (req, res) => {
  register(req, res);
});

app.put("/api/updateList/:id", (req, res) => {
  updateList(req, res);
});

app.delete("/api/deleteList/:id", (req, res) => {
  deleteList(req, res);
});

app.post("/api/searchPage", (req, res) => {
  searchPage(req, res);
});

app.post("/searchVague", (req, res) => {
  searchVague(req, res);
});

// 修改临时文件夹配置
const uploadMiddleware = multer({
  dest: 'temp/',  // 临时文件存储目录
  limits: {
    fileSize: 10 * 1024 * 1024,  // 限制文件大小为10MB
  }
});

// 阿里云OSS上传路由
app.post('/api/oss/upload', uploadMiddleware.single('file'), handleOssUpload);

app.get("/captcha", (req, res) => {
  captcha(req, res);
});

app.ws("/socket", function (ws, req) {
  ws.send(
    `${dayjs(new Date()).format("YYYY年MM月DD日HH时mm分ss秒")}成功连接socket`
  );

  // 监听客户端是否关闭socket
  ws.on("close", function (msg) {
    console.log("客户端已关闭socket", msg);
    ws.close();
  });

  // 监听客户端发送的消息
  ws.on("message", function (msg) {
    // 如果客户端发送close，服务端主动关闭该socket
    if (msg === "close") ws.close();

    ws.send(
      `${dayjs(new Date()).format(
        "YYYY年MM月DD日HH时mm分ss秒"
      )}接收到客户端发送的信息，服务端返回信息：${msg}`
    );
  });
});

// 文件上传中间件配置
const fileUploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, 'temp/')
    },
    filename: function (req, file, cb) {
      // 处理中文文件名
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      cb(null, 'file-' + uniqueSuffix + path.extname(originalName));
    }
  }),
  limits: {
    fileSize: 50 * 1024 * 1024  // 限制50MB
  }
}).array('files', 10);  // 最多10个文件

// 添加文件上传路由
app.post('/api/files/upload', fileUploadMiddleware, handleFileUpload);

// 文件夹创建路由
app.post('/api/folders', handleCreateFolder);

// 文件列表查询路由
app.get('/api/files', handleListFiles);

// 带路径的文件树结构查询路由
app.get('/api/files/tree', getFileTree);

// 重命名路由
app.put('/api/files/rename', handleRename);

// 删除路由
app.delete('/api/files/:id', handleDelete);

// 批量上传路由
const batchUploadMiddleware = multer({ dest: 'temp/' });
app.post('/api/files/batch-upload', batchUploadMiddleware.array('files'), handleBatchFileUpload);

// 批量删除路由
app.post('/api/files/batch-delete', handleBatchDelete);

// 排序路由
app.put('/api/files/sort', handleSort);

// 头像上传中间件配置
const avatarUploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, 'temp/')
    },
    filename: function (req, file, cb) {
      // 处理中文文件名
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      cb(null, 'avatar-' + uniqueSuffix + path.extname(originalName));
    }
  }),
  limits: {
    fileSize: 5 * 1024 * 1024,  // 限制5MB
    files: 1
  },
  fileFilter: (req, file, cb) => {
    // 处理中文文件名
    file.originalname = Buffer.from(file.originalname, 'latin1').toString('utf8');
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('只允许上传图片文件'));
    }
  }
});

// 头像上传路由
app.post('/api/user/avatar', avatarUploadMiddleware.single('avatar'), handleAvatarUpload);

// 微信头像上传路由
app.post('/api/wx/upload-avatar', avatarUploadMiddleware.single('avatar'), handleWxAvatarUpload);

// 添加测试路由
app.get('/api/test-db', async (req, res) => {
  try {

    res.json({
      success: true,
      data: {
        message: '3-26 11:42'
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// 微信相关路由
app.post('/api/wx/qrcode', handleGetWxacode);
app.post('/api/wx/login', handleWxGetOpenId);
app.post('/api/wx/subscribe', handleSendSubscribeMessage);
app.post('/api/wx/register', handleWxRegister);

// 更新用户资料
app.post('/api/wx/update-profile', handleUpdateProfile);

// 用户反馈路由
app.post('/api/wx/feedback', handleSubmitFeedback);

// 更新文件或文件夹图标
app.patch('/api/files/icon', handleUpdateIcon);

// open(`http://localhost:${config.port}`); // 自动打开默认浏览器
