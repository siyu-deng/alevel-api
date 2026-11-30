
export class CacheService {
    private static instance: CacheService;
    private cache: Map<string, any>;
    private cacheTimers: Map<string, NodeJS.Timeout>;
    private subscribers: Map<string, Set<Function>>;
    
    private constructor() {
        this.cache = new Map();
        this.cacheTimers = new Map();
        this.subscribers = new Map();
    }

    static getInstance(): CacheService {
        if (!CacheService.instance) {
            CacheService.instance = new CacheService();
        }
        return CacheService.instance;
    }

    // 设置缓存
    set(key: string, value: any, ttl: number = 300000): void {  // 默认5分钟
        this.cache.set(key, {
            value,
            timestamp: Date.now()
        });

        // 清除旧的定时器
        if (this.cacheTimers.has(key)) {
            clearTimeout(this.cacheTimers.get(key));
        }

        // 设置新的定时器
        const timer = setTimeout(() => {
            this.cache.delete(key);
            this.cacheTimers.delete(key);
        }, ttl);

        this.cacheTimers.set(key, timer);
        
        // 通知订阅者
        this.notifySubscribers(key, value);
    }

    // 获取缓存
    get(key: string): any | null {
        const data = this.cache.get(key);
        if (!data) return null;
        return data.value;
    }

    // 检查是否过期
    isExpired(key: string, ttl: number = 300000): boolean {
        const data = this.cache.get(key);
        if (!data) return true;
        return Date.now() - data.timestamp > ttl;
    }

    // 订阅缓存更新
    subscribe(key: string, callback: Function): void {
        if (!this.subscribers.has(key)) {
            this.subscribers.set(key, new Set());
        }
        this.subscribers.get(key).add(callback);
    }

    // 取消订阅
    unsubscribe(key: string, callback: Function): void {
        if (this.subscribers.has(key)) {
            this.subscribers.get(key).delete(callback);
        }
    }

    // 通知订阅者
    private notifySubscribers(key: string, value: any): void {
        if (this.subscribers.has(key)) {
            this.subscribers.get(key).forEach(callback => {
                try {
                    callback(value);
                } catch (error) {
                }
            });
        }
    }
} 