import axios from 'axios';
import { wxConfig } from '../config/wx.config';

export class WxService {
  private accessToken: string | null = null;
  private expiresTime: number = 0;

  constructor() {
    // 初始化时获取 access_token
    this.refreshAccessToken();
  }

  // 获取/刷新访问令牌
  private async refreshAccessToken(): Promise<string> {
    try {
      const response = await axios.get('https://api.weixin.qq.com/cgi-bin/token', {
        params: {
          grant_type: 'client_credential',
          appid: wxConfig.appId,
          secret: wxConfig.appSecret
        }
      });


      console.log('获取微信access_token:',response.data);

      if (response.data.access_token) {
        this.accessToken = response.data.access_token;
        // 提前5分钟刷新
        this.expiresTime = Date.now() + (response.data.expires_in - 300) * 1000;
        return this.accessToken;
      } else {
        throw new Error(response.data.errmsg || '获取access_token失败');
      }
    } catch (error) {
      throw error;
    }
  }

  // 获取 access_token
  async getAccessToken(): Promise<string> {
    if (!this.accessToken || Date.now() >= this.expiresTime) {
      return await this.refreshAccessToken();
    }
    return this.accessToken;
  }

  // 获取小程序码
  async getWxacode(scene: string, page: string = 'pages/index/index'): Promise<Buffer> {
    try {
      const accessToken = await this.getAccessToken();
      const response = await axios.post('https://api.weixin.qq.com/wxa/getwxacodeunlimit', {
        scene,
        page,
        check_path: true,
        env_version: 'release' // release, trial, develop
      }, {
        params: { access_token: accessToken },
        responseType: 'arraybuffer'
      });

      if (response.status === 200) {
        return Buffer.from(response.data);
      } else {
        throw new Error('获取小程序码失败');
      }
    } catch (error) {
      throw error;
    }
  }

  // 发送订阅消息
  async sendSubscribeMessage(openid: string, templateId: string, data: any): Promise<void> {
    try {
      const accessToken = await this.getAccessToken();
      const response = await axios.post('https://api.weixin.qq.com/cgi-bin/message/subscribe/send', {
        touser: openid,
        template_id: templateId,
        data
      }, {
        params: { access_token: accessToken }
      });

      if (response.data.errcode !== 0) {
        throw new Error(response.data.errmsg || '发送订阅消息失败');
      }
    } catch (error) {
      throw error;
    }
  }

  // 获取用户信息
  async getUserInfo(code: string): Promise<any> {
    try {
      console.log('正在获取用户信息, code:', code);
      const response = await axios.get('https://api.weixin.qq.com/sns/jscode2session', {
        params: {
          appid: wxConfig.appId,
          secret: wxConfig.appSecret,
          js_code: code,
          grant_type: 'authorization_code'
        }
      });

      console.log('微信API返回原始数据:', response);
      console.log('微信返回数据:', response.data);

      if (response.data.errcode) {
        throw new Error(response.data.errmsg || '获取用户信息失败');
      }

      return response.data;
    } catch (error) {
      console.error('获取用户信息失败，完整错误:', error);
      throw error;
    }
  }

  // 获取手机号
  async getPhoneNumber(code: string): Promise<string> {
    try {
      const accessToken = await this.getAccessToken();
      const response = await axios.post(
        'https://api.weixin.qq.com/wxa/business/getuserphonenumber',
        { code },
        { params: { access_token: accessToken } }
      );

      console.log('获取手机号返回数据:', response.data);

      if (response.data.errcode !== 0) {
        throw new Error(response.data.errmsg || '获取手机号失败');
      }

      return response.data.phone_info.phoneNumber;
    } catch (error) {
      throw error;
    }
  }
}

export default WxService; 