import { Spider } from 'catvod';

export default class TestSpider extends Spider {
    async init(extend) {}

    async homeContent(filter) {
        return {
            class: [{ type_id: "test", type_name: "测试分类" }],
            filters: {}
        };
    }

    async homeVideoContent() {
        return { list: [] };
    }

    async categoryContent(tid, pg, filter, extend) {
        return {
            page: 1,
            pagecount: 1,
            total: 0,
            list: []
        };
    }

    async detailContent(ids) {
        return { list: [] };
    }

    async searchContent(key, quick, pg = "1") {
        return { page: 1, pagecount: 0, total: 0, list: [] };
    }

    async playerContent(flag, id, vipFlags) {
        return {};
    }
}