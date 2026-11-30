import * as fs from "fs";
import secret from "../config";
import * as mysql from "mysql2/promise";
import * as jwt from "jsonwebtoken";
import { createHash, timingSafeEqual } from "crypto";
import { Message } from "../utils/enums";
import getFormatDate from "../utils/date";
import { pool } from "../utils/mysql";
import { Request, Response } from "express";
import { createMathExpr } from "svg-captcha";
import { FileInfo, SearchResult } from '../types/file';
import { FileService } from '../services/file.service';
import { OssService } from '../services/oss.service';
import { saveTempFile, deleteTempFile } from '../utils/file.utils';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import * as path from 'path';
import { WxService } from '../services/wx.service';
import axios from 'axios';
import { extname } from 'path';
import { CacheService } from '../services/cache.service';
import * as multer from 'multer';
import express from 'express';

const utils = require("@pureadmin/utils");

const fileService = new FileService();
const ossService = new OssService();
const wxService = new WxService();

/** 保存验证码 */
let generateVerify: number;

/** 过期时间 单位：毫秒 默认 1分钟过期，方便演示 */
let expiresIn = 60000;

/**
 * @typedef Error
 * @property {string} code.required
 */

/**
 * @typedef Response
 * @property {[integer]} code
 */

// /**
//  * @typedef Login
//  * @property {string} username.required - 用户名 - eg: admin
//  * @property {string} password.required - 密码
//  * @property {integer} verify.required - 验证码
//  */

/**
 * @typedef Login
 * @property {string} username.required - 用户名 - eg: admin
 * @property {string} password.required - 密码
 */

/**
 * @route POST /login
 * @param {Login.model} point.body.required - the new point
 * @produces application/json application/xml
 * @consumes application/json application/xml
 * @summary 登录
 * @group 用户登录、注册相关
 * @returns {Response.model} 200
 * @returns {Array.<Login>} Login
 * @headers {integer} 200.X-Rate-Limit
 * @headers {string} 200.X-Expires-After
 * @security JWT
 */

// 管理员登录
const login = async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;
    console.log('收到管理员登录请求:', { username });

    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      return res.status(503).json({
        success: false,
        data: { message: "管理员登录尚未配置" }
      });
    }

    const adminUser = {
      id: 1,
      username: 'admin',
      role: 'admin'
    };

    // 验证用户名
    if (username !== adminUser.username) {
      return res.json({
        success: false,
        data: { message: Message[1] }  // "用户名不存在"
      });
    }

    // 验证密码
    const expectedHash = createHash("sha256").update(adminPassword).digest();
    if (typeof password !== "string" ||
        !timingSafeEqual(createHash("sha256").update(password).digest(), expectedHash)) {
      return res.json({
        success: false,
        data: { message: Message[3] }  // "密码错误"
      });
    }

    // 生成访问令牌
    const accessToken = jwt.sign(
      {
        accountId: adminUser.id,
        role: adminUser.role
      },
      secret.jwtSecret,
      { expiresIn }
    );

    // 登录成功
    res.json({
      success: true,
      data: {
        message: Message[2],  // "登录成功"
        username: adminUser.username,
        roles: ["admin"],
        accessToken,
        refreshToken: "eyJhbGciOiJIUzUxMiJ9.adminRefresh",
        expires: new Date().getTime() + expiresIn,
        pureAdminBackend: "这个标识是pure-admin-backend真实后端返回的接口，只是为了演示"
      }
    });

  } catch (error) {
    console.error('管理员登录失败:', error);
    res.status(500).json({
      success: false,
      message: error.message || '登录失败'
    });
  }
};

// /**
//  * @typedef Register
//  * @property {string} username.required - 用户名
//  * @property {string} password.required - 密码
//  * @property {integer} verify.required - 验证码
//  */
/**
 * @typedef Register
 * @property {string} username.required - 用户名
 * @property {string} password.required - 密码
 */

/**
 * @route POST /register
 * @param {Register.model} point.body.required - the new point
 * @produces application/json application/xml
 * @consumes application/json application/xml
 * @summary 注册
 * @group 用户登录、注册相关
 * @returns {Response.model} 200
 * @returns {Array.<Register>} Register
 * @headers {integer} 200.X-Rate-Limit
 * @headers {string} 200.X-Expires-After
 * @security JWT
 */

const register = async (req: Request, res: Response) => {
  // const { username, password, verify } = req.body;
  const { username, password } = req.body;
  // if (generateVerify !== verify)
  //   return res.json({
  //     success: false,
  //     data: { message: Message[0] },
  //   });
  if (password.length < 6)
    return res.json({
      success: false,
      data: { message: Message[4] },
    });
  let sql: string =
    "select * from users where username=" + "'" + username + "'";
  const [rows] = await pool.execute<RowDataPacket[]>(sql);
  if (Array.isArray(rows) && rows.length > 0) {
    await res.json({
      success: false,
      data: { message: Message[5] },
    });
  } else {
    let time = await getFormatDate();
    let sql: string =
      "insert into users (username,password,time) value(" +
      "'" +
      username +
      "'" +
      "," +
      "'" +
      createHash("md5").update(password).digest("hex") +
      "'" +
      "," +
      "'" +
      time +
      "'" +
      ")";
    await pool.execute(sql);
    await res.json({
      success: true,
      data: { message: Message[6] },
    });
  }
};

/**
 * @typedef UpdateList
 * @property {string} username.required - 用户名 - eg: admin
 */

/**
 * @route PUT /updateList/{id}
 * @summary 列表更新
 * @param {UpdateList.model} point.body.required - 用户名
 * @param {UpdateList.model} id.path.required - 用户id
 * @group 用户管理相关
 * @returns {object} 200
 * @returns {Array.<UpdateList>} UpdateList
 * @security JWT
 */

const updateList = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { username } = req.body;
  let payload = null;
  try {
    const authorizationHeader = req.get("Authorization") as string;
    const accessToken = authorizationHeader.substr("Bearer ".length);
    payload = jwt.verify(accessToken, secret.jwtSecret);
  } catch (error) {
    return res.status(401).end();
  }
  let modifySql: string = "UPDATE users SET username = ? WHERE id = ?";
  let sql: string = "select * from users where id=" + id;
  const [rows] = await pool.execute<RowDataPacket[]>(sql);
  await pool.execute(modifySql, [username, id]);
  await res.json({
    success: true,
    data: { message: Message[7] },
  });
};

/**
 * @typedef DeleteList
 * @property {integer} id.required - 当前id
 */

/**
 * @route DELETE /deleteList/{id}
 * @summary 列表删除
 * @param {DeleteList.model} id.path.required - 用户id
 * @group 用户管理相关
 * @returns {object} 200
 * @returns {Array.<DeleteList>} DeleteList
 * @security JWT
 */

const deleteList = async (req: Request, res: Response) => {
  const { id } = req.params;
  let payload = null;
  try {
    const authorizationHeader = req.get("Authorization") as string;
    const accessToken = authorizationHeader.substr("Bearer ".length);
    payload = jwt.verify(accessToken, secret.jwtSecret);
  } catch (error) {
    return res.status(401).end();
  }
  let sql: string = "DELETE FROM users where id=" + "'" + id + "'";
  await pool.execute(sql);
  await res.json({
    success: true,
    data: { message: Message[8] },
  });
};

/**
 * @typedef SearchPage
 * @property {integer} page.required - 第几页 - eg: 1
 * @property {integer} size.required - 数据量（条）- eg: 5
 */

/**
 * @route POST /searchPage
 * @param {SearchPage.model} point.body.required - the new point
 * @produces application/json application/xml
 * @consumes application/json application/xml
 * @summary 分页查询
 * @group 用户管理相关
 * @returns {Response.model} 200
 * @returns {Array.<SearchPage>} SearchPage
 * @headers {integer} 200.X-Rate-Limit
 * @headers {string} 200.X-Expires-After
 * @security JWT
 */

const searchPage = async (req: Request, res: Response) => {
  const { page, size } = req.body;
  let payload = null;
  try {
    const authorizationHeader = req.get("Authorization") as string;
    const accessToken = authorizationHeader.substr("Bearer ".length);
    payload = jwt.verify(accessToken, secret.jwtSecret);
  } catch (error) {
    return res.status(401).end();
  }
  let sql: string =
    "select * from users limit " + size + " offset " + size * (page - 1);
  const [rows] = await pool.execute<RowDataPacket[]>(sql);
  await res.json({
    success: true,
    data: rows,
  });
};

/**
 * @typedef SearchVague
 * @property {string} username.required - 用户名  - eg: admin
 */

/**
 * @route POST /searchVague
 * @param {SearchVague.model} point.body.required - the new point
 * @produces application/json application/xml
 * @consumes application/json application/xml
 * @summary 模糊查询
 * @group 用户管理相关
 * @returns {Response.model} 200
 * @returns {Array.<SearchVague>} SearchVague
 * @headers {integer} 200.X-Rate-Limit
 * @headers {string} 200.X-Expires-After
 * @security JWT
 */

const searchVague = async (req: Request, res: Response) => {
  const { username } = req.body;
  let payload = null;
  try {
    const authorizationHeader = req.get("Authorization") as string;
    const accessToken = authorizationHeader.substr("Bearer ".length);
    payload = jwt.verify(accessToken, secret.jwtSecret);
  } catch (error) {
    return res.status(401).end();
  }
  if (username === "" || username === null)
    return res.json({
      success: false,
      data: { message: Message[9] },
    });
  let sql: string = "select * from users";
  sql += " WHERE username LIKE " + mysql.escape("%" + username + "%");
  const [rows] = await pool.execute<RowDataPacket[]>(sql);
  await res.json({
    success: true,
    data: rows,
  });
};

// express-swagger-generator中没有文件上传文档写法，所以请使用postman调试
const upload = async (req: Request, res: Response) => {
  // 文件存放地址
  const des_file: any = (index: number) =>
    "./public/files/" + req.files[index].originalname;
  let filesLength = req.files.length as number;
  let result = [];

  function asyncUpload() {
    return new Promise((resolve, rejects) => {
      (req.files as Array<any>).forEach((ev, index) => {
        fs.readFile(req.files[index].path, function (err, data) {
          fs.writeFile(des_file(index), data, function (err) {
            if (err) {
              rejects(err);
            } else {
              while (filesLength > 0) {
                result.push({
                  filename: req.files[filesLength - 1].originalname,
                  filepath: utils.getAbsolutePath(des_file(filesLength - 1)),
                });
                filesLength--;
              }
              if (filesLength === 0) resolve(result);
            }
          });
        });
      });
    });
  }

  asyncUpload()
    .then((fileList) => {
      res.json({
        success: true,
        data: {
          message: Message[11],
          fileList,
        },
      });
    })
    .catch(() => {
      res.json({
        success: false,
        data: {
          message: Message[10],
          fileList: [],
        },
      });
    });
};

/**
 * @route GET /captcha
 * @summary 图形验证码
 * @group captcha - 图形验证码
 * @returns {object} 200
 */

const captcha = async (req: Request, res: Response) => {
  const create = createMathExpr({
    mathMin: 1,
    mathMax: 4,
    mathOperator: "+",
  });
  generateVerify = Number(create.text);
  res.type("svg"); // 响应的类型
  res.json({ success: true, data: { text: create.text, svg: create.data } });
};

interface FileController {
  // 文件操作
  uploadFile(file: Express.Multer.File, parentId: number): Promise<FileInfo>;
  deleteFile(fileId: number): Promise<void>;

  // 文件夹操作
  createFolder(name: string, parentId: number): Promise<FileInfo>;
  deleteFolder(folderId: number): Promise<void>;

  // 通用操作
  list(parentId: number): Promise<FileInfo[]>;
  move(sourceId: number, targetParentId: number): Promise<void>;
  rename(id: number, newName: string): Promise<void>;
  updateSort(id: number, newIndex: number): Promise<void>;
  search(keyword: string): Promise<SearchResult[]>;
}

// 文件上传处理函数
async function handleFileUpload(req: Request & { user?: { id: number } }, res: Response) {
    const results = [];
    const files = req.files as Express.Multer.File[];
    const parentId = req.body.parentId ? parseInt(req.body.parentId) : null;
    const userId = 1;  // 使用默认用户ID

    try {
        for (const file of files) {
            try {
                const startTime = Date.now();

                // 处理文件名，支持中文
                const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');

                // 上传到OSS
                const ossUrl = await ossService.uploadFile(file.path, `uploads/${file.filename}`);
                const endTime = Date.now();

                // 查询当前目录下最大的 sort_index，新文件排到最后
                const [[maxSortResult]] = await pool.execute<RowDataPacket[]>(
                    'SELECT MAX(sort_index) as maxSort FROM files WHERE parent_id <=> ?',
                    [parentId]
                );
                const sortIndex = (maxSortResult?.maxSort || 0) + 1;

                // 创建文件记录
                const fileInfo = await fileService.createFileRecord({
                    name: originalName,
                    type: 'file',
                    mime_type: file.mimetype,
                    size: file.size,
                    oss_url: ossUrl,
                    parent_id: parentId,
                    owner_id: userId,
                    sort_index: sortIndex,
                    icon_url: null  // 设置默认图标为null
                });

                results.push({
                    success: true,
                    file: fileInfo
                });

                // 删除临时文件
                fs.unlinkSync(file.path);
            } catch (error) {
                results.push({
                    success: false,
                    file: file.originalname,
                    error: error.message
                });

                // 确保临时文件被删除
                if (fs.existsSync(file.path)) {
                    fs.unlinkSync(file.path);
                }
            }
        }

        res.json({
            success: true,
            data: results
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message || '文件上传失败'
        });
    }
}

// 配置multer中间件
const uploadMiddleware = multer({
  dest: 'temp/',  // 临时文件存储目录
  limits: {
    fileSize: 10 * 1024 * 1024,  // 限制文件大小为10MB
  }
});

// 阿里云oss通用上传接口
async function handleOssUpload(req: Request & { user?: { id: number } }, res: Response) {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: '请选择要上传的文件'
      });
    }

    // 处理文件名，支持中文
    const originalName = decodeURIComponent(req.file.originalname);
    const ext = path.extname(originalName);
    const fileName = `${Date.now()}_${Math.random().toString(36).substr(2)}${ext}`;
    
    // 上传到OSS
    const ossUrl = await ossService.uploadFile(req.file.path, `upload/${fileName}`);
    
    // 删除临时文件
    fs.unlinkSync(req.file.path);

    res.json({
      success: true,
      data: {
        url: ossUrl,
        name: originalName
      }
    });
  } catch (error) {
    console.error('文件上传失败:', error);
    // 确保临时文件被删除
    if (req.file?.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({
      success: false,
      message: '文件上传失败'
    });
  }
}

// 创建文件夹处理函数
async function handleCreateFolder(req: Request & { user?: { id: number } }, res: Response) {
  try {
    const { name, parentId } = req.body;
    const ownerId = req.user?.id || 1;

    // 验证文件夹名称
    if (!name || typeof name !== 'string') {
      return res.status(400).json({
        success: false,
        message: '文件夹名称不能为空'
      });
    }

    // 将 undefined 转换为 null
    const actualParentId = parentId === undefined ? null : Number(parentId);

    const folder = await fileService.createFolder(name, actualParentId, ownerId);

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
}

// 添加查询文件列表的处理函数
async function handleListFiles(req: Request & { user?: { id: number } }, res: Response) {
  try {
    const ownerId = req.user?.id || 1;
    const parentId = req.query.parentId ? Number(req.query.parentId) : null;

    const files = await fileService.list(parentId, ownerId);

    res.json({
      success: true,
      data: files
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
}

// 获取文件树
const getFileTree = async (req: Request & { user?: { id: number } }, res: Response) => {
    try {
        const ownerId = req.user?.id || 1;
        
        // 直接使用 fileService 的缓存方法
        const fileTree = await fileService.getFileTree();
        
        res.json({
            success: true,
            data: fileTree
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// 重命名处理函数
async function handleRename(req: Request & { user?: { id: number } }, res: Response) {
  try {
    const { id, name } = req.body;
    const ownerId = req.user?.id || 1;

    // 检查 id
    if (!id) {
      return res.status(400).json({
        success: false,
        message: '请提供文件/文件夹ID'
      });
    }

    // 检查 name - 增加对空字符串的验证
    if (!name || name.trim() === '') {
      return res.status(400).json({
        success: false,
        message: '名称不能为空'
      });
    }

    await fileService.rename(Number(id), name.trim(), ownerId);

    res.json({
      success: true,
      message: '重命名成功'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
}

// 删除处理函数
async function handleDelete(req: Request & { user?: { id: number } }, res: Response) {
  try {
    const { id } = req.params;
    const ownerId = req.user?.id || 1;

    // 获取文件/文件夹信息
    const [item] = await pool.execute<RowDataPacket[]>(
      'SELECT * FROM files WHERE id = ? AND owner_id = ?',
      [id, ownerId]
    );

    if (!item[0]) {
      return res.status(404).json({
        success: false,
        message: '文件或文件夹不存在'
      });
    }

    if (item[0].type === 'folder') {
      await fileService.deleteFolder(Number(id), ownerId);
    } else {
      await fileService.deleteFile(Number(id), ownerId);
    }

    res.json({
      success: true,
      message: '删除成功'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
}

// 批量上传处理函数
async function handleBatchFileUpload(req: Request & { user?: { id: number } }, res: Response) {
  try {
    const { parentId } = req.body;
    const files = req.files as Express.Multer.File[];
    const ownerId = req.user?.id || 1;
    const results = [];

    for (const file of files) {
      try {
        // 1. 保存到临时目录
        const tempPath = await saveTempFile(file);

        // 2. 上传到OSS
        const ossUrl = await ossService.uploadFile(tempPath, file.originalname);

        // 3. 获取当前文件夹下的最大排序索引（<=> 兼容根目录 parent_id 为 NULL 的情况）
        const [[maxSortResult]] = await pool.execute<RowDataPacket[]>(
          'SELECT MAX(sort_index) as maxSort FROM files WHERE parent_id <=> ?',
          [parentId]
        );
        const sortIndex = (maxSortResult?.maxSort || 0) + 1;

        // 4. 记录到数据库
        const fileInfo = await fileService.createFileRecord({
          name: file.originalname,
          type: 'file',
          mime_type: file.mimetype,
          size: file.size,
          oss_url: ossUrl,
          parent_id: parentId,
          owner_id: ownerId,
          sort_index: sortIndex
        });

        // 5. 删除临时文件
        await deleteTempFile(tempPath);

        results.push({
          success: true,
          file: fileInfo
        });
      } catch (error) {
        results.push({
          success: false,
          file: file.originalname,
          error: error.message
        });
      }
    }

    res.json({
      success: true,
      data: results
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
}

// 批量删除处理函数
async function handleBatchDelete(req: Request & { user?: { id: number } }, res: Response) {
  try {
    const { ids } = req.body;
    const ownerId = req.user?.id || 1;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: '请提供要删除的文件/文件夹ID列表'
      });
    }

    const results = [];
    for (const id of ids) {
      try {
        // 获取文件/文件夹信息
        const [item] = await pool.execute<RowDataPacket[]>(
          'SELECT * FROM files WHERE id = ? AND owner_id = ?',
          [id, ownerId]
        );

        if (!item[0]) {
          results.push({
            success: false,
            id,
            error: '文件或文件夹不存在'
          });
          continue;
        }

        if (item[0].type === 'folder') {
          await fileService.deleteFolder(Number(id), ownerId);
        } else {
          await fileService.deleteFile(Number(id), ownerId);
        }

        results.push({
          success: true,
          id
        });
      } catch (error) {
        results.push({
          success: false,
          id,
          error: error.message
        });
      }
    }

    res.json({
      success: true,
      data: results
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
}

// 排序处理函数
async function handleSort(req: Request & { user?: { id: number } }, res: Response) {
  try {
    const { parentId, items } = req.body;
    const ownerId = req.user?.id || 1;

    // 验证参数
    if (!Array.isArray(items)) {
      return res.status(400).json({
        success: false,
        message: '请提供排序项数组'
      });
    }

    // 验证每个排序项
    for (const item of items) {
      if (!item.id || typeof item.sortIndex !== 'number') {
        return res.status(400).json({
          success: false,
          message: '排序项格式错误'
        });
      }
    }

    // 将 undefined 转换为 null
    const actualParentId = parentId === undefined ? null : Number(parentId);

    // 批量更新排序
    await fileService.updateBatchSort(items, actualParentId, ownerId);

    res.json({
      success: true,
      message: '排序更新成功'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
}

// 处理头像上传
const handleAvatarUpload = async (req: Request & { user?: { id: number } }, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: '请选择要上传的头像'
      });
    }

    const userId = req.user?.id || req.body.userId;
    const file = req.file;

    console.log('收到头像上传请求, 请求体:', req.file);

    // try {
    //   // 生成OSS存储路径 - 存储到 user 目录下
    //   const fileName = `user/avatar_${userId}_${Date.now()}${path.extname(file.originalname)}`;

    //   // 上传到OSS
    //   const ossUrl = await ossService.uploadFile(file.path, fileName);

    //   // 更新用户表中的头像URL
    //   await pool.execute(
    //     'UPDATE users SET avatar = ? WHERE id = ?',
    //     [ossUrl, userId]
    //   );

    //   // 删除临时文件
    //   await fs.promises.unlink(file.path);

    //   res.json({
    //     success: true,
    //     data: {
    //       avatarUrl: ossUrl
    //     }
    //   });
    // } catch (error) {
    //   // 删除临时文件
    //   await fs.promises.unlink(file.path).catch(() => { });
    //   throw error;
    // }
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || '头像上传失败'
    });
  }
};

// 获取小程序码
const handleGetWxacode = async (req: Request, res: Response) => {
  try {
    const { scene, page } = req.body;
    const buffer = await wxService.getWxacode(scene, page);

    res.type('image/png').send(buffer);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// 处理微信登录
const handleWxGetOpenId = async (req: Request, res: Response) => {
  console.log('收到微信登录请求, 请求体:', req.body);
  try {
    const { code, phoneCode } = req.body;
    if (!code || !phoneCode) {
      return res.status(400).json({
        success: false,
        message: '请提供完整的登录信息'
      });
    }

    // 1. 获取微信用户信息（openid）
    const wxUserInfo = await wxService.getUserInfo(code);
    console.log('微信登录返回数据:', wxUserInfo);

    if (wxUserInfo.errcode) {
      return res.status(400).json({
        success: false,
        message: wxUserInfo.errmsg === 'code been used' ?
          '登录code已失效，请重新获取' :
          wxUserInfo.errmsg
      });
    }

    // 2. 获取手机号
    let phoneNumber;
    try {
      phoneNumber = await wxService.getPhoneNumber(phoneCode);
      console.log('获取到手机号:', phoneNumber);
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: '获取手机号失败: ' + error.message
      });
    }

    // 3. 查询用户是否存在
    const [rows] = await pool.execute<RowDataPacket[]>(
      'SELECT id, username, openid, is_registered, avatar, phone FROM users WHERE phone = ?',
      [phoneNumber]
    );

    let userInfo = rows[0];

    // 4. 如果用户不存在，创建新用户
    if (!userInfo) {
      // 生成5位随机数作为昵称
      const randomNum = Math.floor(10000 + Math.random() * 90000);
      const defaultUsername = `用户${randomNum}`;
      const defaultAvatar = 'https://ciyu-edu.oss-cn-beijing.aliyuncs.com/user/a50d8b74-0844-4ce5-9901-275d3bd6f0f8.jpeg';

      // 插入新用户
      const [result] = await pool.execute<ResultSetHeader>(
        `INSERT INTO users (
          username, 
          avatar, 
          phone, 
          openid, 
          is_registered,
          time
        ) VALUES (?, ?, ?, ?, true, NOW())`,
        [defaultUsername, defaultAvatar, phoneNumber, wxUserInfo.openid]
      );

      // 查询新创建的用户信息
      const [newUser] = await pool.execute<RowDataPacket[]>(
        'SELECT id, username, openid, is_registered, avatar, phone FROM users WHERE id = ?',
        [result.insertId]
      );

      userInfo = newUser[0];
    }

    // 5. 生成访问令牌
    const accessToken = jwt.sign(
      {
        userId: userInfo.id,
        openid: userInfo.openid
      },
      secret.jwtSecret,
      { expiresIn }
    );

    // 6. 返回用户信息
    res.json({
      success: true,
      data: {
        openid: wxUserInfo.openid,
        sessionKey: wxUserInfo.session_key,
        isRegistered: true,
        userInfo: {
          id: userInfo.id,
          username: userInfo.username,
          avatar: userInfo.avatar,
          phone: userInfo.phone,
          openid: userInfo.openid
        },
        token: accessToken,
        expires: new Date().getTime() + expiresIn
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || '微信登录失败'
    });
  }
};

// 发送订阅消息
const handleSendSubscribeMessage = async (req: Request, res: Response) => {
  try {
    const { openid, templateId, data } = req.body;
    await wxService.sendSubscribeMessage(openid, templateId, data);

    res.json({
      success: true,
      message: '发送成功'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// 处理微信注册
const handleWxRegister = async (req: Request, res: Response) => {
  try {
    const {
      avatarUrl,    // 已上传到OSS的头像URL
      username,     // 用户名称
      phoneCode,    // 手机号获取凭证
      openid       // 用户openid
    } = req.body;

    console.log('收到注册请求数据:', req.body);

    // 1. 参数验证
    if (!avatarUrl || !username || !phoneCode || !openid) {
      return res.status(400).json({
        success: false,
        message: '请提供完整的注册信息'
      });
    }

    // 2. 检查用户是否已存在
    const [existingUsers] = await pool.execute<RowDataPacket[]>(
      'SELECT id FROM users WHERE openid = ?',
      [openid]
    );

    console.log('检查用户是否已存在:', existingUsers);


    if (Array.isArray(existingUsers) && existingUsers.length > 0) {
      console.log('用户已存在');
      return res.status(400).json({
        success: false,
        message: '该微信用户已注册'
      });
    }

    // 3. 获取手机号
    let phoneNumber;
    try {
      phoneNumber = await wxService.getPhoneNumber(phoneCode);
      console.log('获取到手机号:', phoneNumber);
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: '获取手机号失败: ' + error.message
      });
    }

    // 4. 检查手机号是否已被使用
    const [existingPhones] = await pool.execute<RowDataPacket[]>(
      'SELECT id FROM users WHERE phone = ?',
      [phoneNumber]
    );

    if (Array.isArray(existingPhones) && existingPhones.length > 0) {
      return res.status(400).json({
        success: false,
        message: '该手机号已被注册'
      });
    }

    // 5. 保存用户信息
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO users (
                username, 
                avatar, 
                phone, 
                openid, 
                is_registered,
                time
            ) VALUES (?, ?, ?, ?, true, NOW())`,
      [username, avatarUrl, phoneNumber, openid]
    );

    // 6. 生成访问令牌
    const accessToken = jwt.sign(
      {
        userId: result.insertId,
        openid: openid
      },
      secret.jwtSecret,
      { expiresIn }
    );

    // 7. 返回用户信息和令牌
    res.json({
      success: true,
      data: {
        userInfo: {
          id: result.insertId,
          username,
          avatar: avatarUrl,
          phone: phoneNumber,
          openid
        },
        token: accessToken,
        expires: new Date().getTime() + expiresIn
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || '注册失败'
    });
  }
};

// 处理微信头像上传
const handleWxAvatarUpload = async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: '请选择要上传的头像'
      });
    }

    const file = req.file;
    console.log('收到头像上传请求:', file);

    try {
      // 处理中文文件名
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      // 生成OSS存储路径，使用时间戳避免重名
      const fileName = `user/avatar_${Date.now()}_${encodeURIComponent(originalName)}`;

      // 上传到OSS
      const ossUrl = await ossService.uploadFile(file.path, fileName);
      console.log('头像上传成功, URL:', ossUrl);

      // 删除临时文件
      await fs.promises.unlink(file.path);

      res.json({
        success: true,
        data: {
          url: ossUrl
        }
      });
    } catch (error) {
      // 删除临时文件
      await fs.promises.unlink(file.path).catch(() => { });
      throw error;
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || '头像上传失败'
    });
  }
};

// 处理更新用户资料
const handleUpdateProfile = async (req: Request, res: Response) => {
  try {
    const { avatar, username, openid } = req.body;


    console.log('收到更新用户资料请求:', req.body);


    // 参数验证
    if (!openid) {
      return res.status(400).json({
        success: false,
        message: '缺少必要参数'
      });
    }

    // 检查用户是否存在
    const [existingUsers] = await pool.execute<RowDataPacket[]>(
      'SELECT id, username, avatar, phone, openid, is_registered FROM users WHERE openid = ?',
      [openid]
    );

    if (!existingUsers[0]) {
      return res.status(404).json({
        success: false,
        message: '用户不存在'
      });
    }

    // 构建更新字段
    const updates = [];
    const values = [];

    if (avatar) {
      updates.push('avatar = ?');
      values.push(avatar);
    }

    if (username) {
      updates.push('username = ?');
      values.push(username);
    }

    // 如果有需要更新的字段
    if (updates.length > 0) {
      values.push(openid); // 添加 WHERE 条件的参数

      // 执行更新
      await pool.execute(
        `UPDATE users SET ${updates.join(', ')} WHERE openid = ?`,
        values
      );
    }

    // 获取更新后的用户信息
    const [updatedUser] = await pool.execute<RowDataPacket[]>(
      'SELECT id, username, avatar, phone, openid, is_registered FROM users WHERE openid = ?',
      [openid]
    );

    // 返回更新后的用户信息
    res.json({
      success: true,
      data: {
        userInfo: {
          id: updatedUser[0].id,
          username: updatedUser[0].username,
          avatar: updatedUser[0].avatar,
          phone: updatedUser[0].phone,
          openid: updatedUser[0].openid,
          isRegistered: updatedUser[0].is_registered
        }
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || '更新用户资料失败'
    });
  }
};

// 处理用户反馈
const handleSubmitFeedback = async (req: Request, res: Response) => {
  try {
    const { content, userId } = req.body;

    // 参数验证
    if (!content || !userId) {
      return res.status(400).json({
        success: false,
        message: '请提供完整的反馈信息'
      });
    }

    // 检查用户是否存在
    const [user] = await pool.execute<RowDataPacket[]>(
      'SELECT id FROM users WHERE id = ?',
      [userId]
    );

    if (!user[0]) {
      return res.status(404).json({
        success: false,
        message: '用户不存在'
      });
    }

    // 保存反馈
    const [result] = await pool.execute<ResultSetHeader>(
      'INSERT INTO feedback (user_id, content) VALUES (?, ?)',
      [userId, content]
    );

    // 返回反馈信息
    res.json({
      success: true,
      data: {
        id: result.insertId,
        userId,
        content,
        status: 'pending',
        createdAt: new Date()
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || '提交反馈失败'
    });
  }
};

// 更新文件或文件夹的图标
async function handleUpdateIcon(req: Request & { user?: { id: number } }, res: Response) {
    try {
        const { id, iconUrl } = req.body;

        if (!id) {
            return res.status(400).json({
                success: false,
                message: '请提供文件或文件夹ID'
            });
        }

        // 如果iconUrl是undefined，将其转换为null
        const actualIconUrl = iconUrl === undefined ? null : iconUrl;

        await fileService.updateIconUrl(id, actualIconUrl);

        res.json({
            success: true,
            message: '图标更新成功'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message || '更新图标失败'
        });
    }
}

export {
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
};
