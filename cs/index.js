/**
 * 猫影视 / TVBox (FongMi QuickJS 规范) 爬虫源
 * 原型转换自: Leospring直播 (OmniBox Python版)
 */

// 1. 从内置 'catvod' 模块导入基类 Spider 和网络请求工具 net
import { Spider, net } from 'catvod';

// 备用接口域名列表（已修复原脚本第二行漏掉逗号的拼接问题）
const HOSTS = [
    "http://api.maiyoux.com:81/mf/",
    "http://api.vipmisss.com:81/xcdsw/",
    "http://api.hclyz.com:81/mf/"
];

// 2. 必须使用 export default 导出一个继承自 Spider 的类
export default class LeospringLiveSpider extends Spider {

    // 构造函数必须保持同步，用来初始化实例属性
    constructor() {
        super();
        this.activeHost = HOSTS[0]; // 当前可用的最优域名
    }

    /**
     * 辅助方法：测速并获取当前可用的域名，同时拉取分类总表 json.txt
     * 使用 net.cached 做 5 分钟 (300000ms) 内存缓存，避免切分类时反复请求卡顿
     */
    async _getCateData() {
        return await net.cached('leospring_cate_data', { ttl: 300000 }, async () => {
            for (const base of HOSTS) {
                try {
                    // net.json 会自动请求并解析 JSON，状态码非 2xx 或非合法 JSON 会直接抛异常进入 catch
                    const data = await net.json(base + "json.txt", { timeout: 5000 });
                    if (data && typeof data === 'object') {
                        this.activeHost = base; // 锁定当前测通的域名
                        return data;
                    }
                } catch (e) {
                    // 当前域名超时或失效，自动尝试下一个
                    continue;
                }
            }
            return {};
        });
    }

    /**
     * [生命周期入口 1] 初始化
     * @param {string} extend 配置文件 config.json 中传入的 ext 字段（字符串）
     */
    async init(extend) {
        // 如果你在 config.json 的 ext 里传了自定义域名，可以在这里覆盖 HOSTS
        if (extend && extend.startsWith('http')) {
            HOSTS.unshift(extend.endsWith('/') ? extend : extend + '/');
        }
        // 预热检测一次可用域名
        await this._getCateData();
    }

    /**
     * [生命周期入口 2] 首页分类与筛选
     * @param {boolean} filter 是否开启筛选
     */
    async homeContent(filter) {
        const cateList = await this._getCateData();
        const classes = [];

        // 遍历 json.txt 的所有键名作为首页顶部分类 Tab
        for (const key of Object.keys(cateList)) {
            classes.push({
                type_id: key,
                type_name: key
            });
        }

        return {
            class: classes,
            filters: {} // 无筛选条件留空对象即可
        };
    }

    /**
     * [生命周期入口 3] 首页推荐视频列表
     * 直播源通常没有单独的首页推荐，直接返回空列表（点击分类 Tab 后由 categoryContent 加载）
     */
    async homeVideoContent() {
        return {
            list: []
        };
    }

    /**
     * [生命周期入口 4] 分类列表与分页
     * @param {string} tid 分类 ID（对应 homeContent 返回的 type_id）
     * @param {string} pg 页码（注意：QuickJS 传入的 pg 通常是字符串，如 "1"）
     * @param {boolean} filter 是否筛选
     * @param {object} extend 筛选参数对象
     */
    async categoryContent(tid, pg, filter, extend) {
        const cateList = await this._getCateData();
        const items = cateList[tid] || [];
        const videos = [];

        for (const item of items) {
            videos.push({
                vod_id: item.address || "",       // 房间列表 JSON 的相对路径（传给 detailContent）
                vod_name: item.title || "未知房间",
                vod_pic: item.xinimg || "",       // 封面图
                vod_remarks: item.Number ? `${item.Number}人` : "" // 右上角角标（原脚本的 Number 字段）
            });
        }

        // 因为接口一次性返回该分类全部数据，所以直接固定 page=1, pagecount=1
        return {
            page: 1,
            pagecount: 1,
            limit: videos.length,
            total: videos.length,
            list: videos
        };
    }

    /**
     * [生命周期入口 5] 详情页与播放列表
     * @param {Array<string>} ids 影片 ID 数组（注意：ids 是数组，取 ids[0]）
     */
    async detailContent(ids) {
        const videoId = ids[0];
        if (!videoId) return { list: [] };

        try {
            // 如果 videoId 本身已经是完整 http 链接则直接请求，否则拼接 activeHost
            const targetUrl = videoId.startsWith('http') ? videoId : (this.activeHost + videoId);
            const data = await net.json(targetUrl, { timeout: 10000 });
            const zhubo = data.zhubo || [];

            // 拼接猫源标准剧集格式：集名$播放地址，多集之间用 # 分隔
            const playUrls = zhubo.map((vod, idx) => {
                // 清理名称中可能存在的 $ 或 # 符号，防止破坏猫源解析格式
                const title = (vod.title || `线路${idx + 1}`).replace(/[$#]/g, ' ');
                const address = vod.address || "";
                return `${title}$${address}`;
            });

            return {
                list: [
                    {
                        vod_id: videoId,
                        vod_name: "直播源",
                        vod_pic: "",
                        vod_content: "QuickJS 适配版直播源",
                        vod_play_from: "Leospring",       // 播放线路名称（多线路用 $$$ 分隔）
                        vod_play_url: playUrls.join('#')  // 播放列表（多线路同样用 $$$ 分隔）
                    }
                ]
            };
        } catch (e) {
            console.error(`详情获取失败: ${e.message}`);
            return { list: [] };
        }
    }

    /**
     * [生命周期入口 6] 搜索
     * @param {string} key 搜索关键词
     * @param {boolean} quick 是否快速搜索
     * @param {string} pg 页码
     */
    async searchContent(key, quick, pg = "1") {
        // 直播源无搜索接口，返回空列表
        return {
            page: 1,
            pagecount: 0,
            total: 0,
            list: []
        };
    }

    /**
     * [生命周期入口 7] 播放地址解析
     * @param {string} flag 线路名（即 vod_play_from 中的值，如 "Leospring"）
     * @param {string} id 播放值（即剧集 $ 后面的 address）
     * @param {Array<string>} vipFlags VIP 标识列表
     */
    async playerContent(flag, id, vipFlags) {
        if (!id) return {};

        return {
            parse: 0, // 0 = 直接播放真实流地址；1 = 交给 App 内置 WebView 嗅探
            url: id,  // 直播流地址（rtmp / flv / m3u8）
            header: {
                "User-Agent": "Mozilla/5.0",
                "Referer": this.activeHost
            }
        };
    }
}