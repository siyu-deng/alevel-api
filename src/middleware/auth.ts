import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import config from '../config';

// 扩展Request类型
declare global {
    namespace Express {
        interface Request {
            user?: {
                id: number;
            };
        }
    }
}

export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader) {
            return res.status(401).json({
                success: false,
                message: '未提供认证令牌'
            });
        }

        const token = authHeader.split(' ')[1];
        if (!token) {
            return res.status(401).json({
                success: false,
                message: '无效的认证令牌格式'
            });
        }

        try {
            const decoded = jwt.verify(token, config.jwtSecret);
            req.user = decoded as { id: number };
            next();
        } catch (error) {
            return res.status(401).json({
                success: false,
                message: '认证令牌已过期或无效'
            });
        }
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: '认证过程发生错误'
        });
    }
}; 