// ============================================================
// 🎓 理學院 (Sciences) 各學系畢業學分規則資料庫
// ============================================================

(function() {
    window.DEPARTMENT_GRADUATION_RULES = window.DEPARTMENT_GRADUATION_RULES || {};

    // ------------------------------------------------------------
    // 1. 數學系 (數學學系)
    // ------------------------------------------------------------
    const mathRules = {
        targetCredits: 128,
        requiredCredits: 55,
        requiredElectiveCredits: 0,  // 核心選讀 6 選 3 共 9 學分已計入系定必修 55 學分，不重複計入必選
        electiveCredits: 45,
        maxOutsideDeptElective: 12,  // 外系選修上限 12 學分
        studyYears: 4,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        disallowedGeneralCourses: [],
        warningNote: '【必修說明】系定必修 55 學分已含核心選讀 6 選 3（111 學年以前為 7 選 3，共 9 學分）。\n【選修限制】數學相關選修至少 33 學分（本系所至少 21 學分，含三四年級或研究所選修至少 3 門）；外系選修至多採計 12 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['數學系'] = {
        '119': { ...mathRules },
        '118': { ...mathRules },
        '117': { ...mathRules },
        '116': { ...mathRules },
        '115': { ...mathRules },
        '114': { ...mathRules }
    };
    window.DEPARTMENT_GRADUATION_RULES['數學學系'] = window.DEPARTMENT_GRADUATION_RULES['數學系'];

    // ------------------------------------------------------------
    // 2. 物理學系 (物理系)
    // ------------------------------------------------------------
    const physRules = {
        targetCredits: 130,
        requiredCredits: 62,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修至少 15 學分已由總選修 40 與外系上限 25 控制
        electiveCredits: 40,         // 總選修 40 學分
        maxOutsideDeptElective: 25,  // 外系選修上限 25 學分
        studyYears: 4,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】本系專業選修至少 15 學分。\n【外系選修】外系選修至多採計 25 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['物理學系'] = {
        '119': { ...physRules },
        '118': { ...physRules },
        '117': { ...physRules },
        '116': { ...physRules },
        '115': { ...physRules },
        '114': { ...physRules }
    };
    window.DEPARTMENT_GRADUATION_RULES['物理系'] = window.DEPARTMENT_GRADUATION_RULES['物理學系'];

    // ------------------------------------------------------------
    // 3. 化學學系 (化學系)
    // ------------------------------------------------------------
    const chemRules111Plus = {
        targetCredits: 128,
        requiredCredits: 59,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修下限已由總選修與外系上限控制
        electiveCredits: 41,         // 總選修 41 學分
        maxOutsideDeptElective: 24,  // 外系選修上限 24 學分
        studyYears: 4,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】本系專業選修至少 17 學分。\n【外系選修】外系選修至多採計 24 學分。'
    };

    const chemRules110 = {
        targetCredits: 128,
        requiredCredits: 59,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修下限已由總選修與外系上限控制
        electiveCredits: 41,         // 總選修 41 學分
        maxOutsideDeptElective: 17,  // 外系選修上限 17 學分
        studyYears: 4,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】本系專業選修至少 24 學分。\n【外系選修】外系選修至多採計 17 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['化學學系'] = {
        '119': { ...chemRules111Plus },
        '118': { ...chemRules111Plus },
        '117': { ...chemRules111Plus },
        '116': { ...chemRules111Plus },
        '115': { ...chemRules111Plus },
        '114': { ...chemRules110 }
    };
    window.DEPARTMENT_GRADUATION_RULES['化學系'] = window.DEPARTMENT_GRADUATION_RULES['化學學系'];

    // ------------------------------------------------------------
    // 4. 地球科學系 (地科系)
    // ------------------------------------------------------------
    const earthRules = {
        targetCredits: 132,
        requiredCredits: 51,
        requiredElectiveCredits: 0,  // 專題研究與核心 5 科課表皆標「選修」且含 2 學分課程，維持 0 並於文字標註
        electiveCredits: 53,
        maxOutsideDeptElective: 12,  // 外系選修上限 12 學分
        studyYears: 4,
        excludedGeneralDomains: ['自然與工程科學'], // 領域通識自然與工程不予採計
        generalDomainCaps: {},
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】專業選修須含「專題研究」2 學期（2 學分；115 學年起改 2 擇 1 新制請依系辦最新規定）及三大領域核心科目 5 科（跨至少 2 領域、同領域至少 3 科，約 13～15 學分；實際畢業以修滿 5 科為準）。\n【外系選修】外系選修至多採計 12 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['地球科學系'] = {
        '119': { ...earthRules },
        '118': { ...earthRules },
        '117': { ...earthRules },
        '116': { ...earthRules },
        '115': { ...earthRules },
        '114': { ...earthRules }
    };
    window.DEPARTMENT_GRADUATION_RULES['地科系'] = window.DEPARTMENT_GRADUATION_RULES['地球科學系'];

    // ------------------------------------------------------------
    // 5. 光電科學與工程學系 (光電系)
    // ------------------------------------------------------------
    const optoRules111Plus = {
        targetCredits: 128,
        requiredCredits: 67,
        requiredElectiveCredits: 0,  // 4 大領域主修 3 門＋副修 2 門課表皆標「選修」，無固定單科名單，維持 0 並於文字標註
        electiveCredits: 33,         // 系定專業選修 15 + 自由選修 18
        maxOutsideDeptElective: 18,  // 自由選修上限 18 學分
        studyYears: 4,
        excludedGeneralDomains: [],
        generalDomainCaps: {
            nature: 4, '自然與工程科學': 4 // 自然與工程科學領域至多採計 2 門 (4 學分)
        },
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】系定專業選修至少 15 學分（4 大領域任選 2 領域，主修 3 門 9 學分＋副修 2 門 6 學分，須為表定課程）。\n【通識限制】本系開出之通識不予採計。\n【外系選修】自由選修上限 18 學分。'
    };

    const optoRules110 = {
        targetCredits: 128,
        requiredCredits: 68,
        requiredElectiveCredits: 0,  // 4 大領域主修 3 門＋副修 2 門課表皆標「選修」，無固定單科名單，維持 0 並於文字標註
        electiveCredits: 32,         // 15 + 17
        maxOutsideDeptElective: 17,
        studyYears: 4,
        excludedGeneralDomains: [],
        generalDomainCaps: {
            nature: 4, '自然與工程科學': 4
        },
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】系定專業選修至少 15 學分（4 大領域任選 2 領域，主修 3 門 9 學分＋副修 2 門 6 學分，須為表定課程）。\n【通識限制】本系開出之通識不予採計。\n【外系選修】自由選修上限 17 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['光電科學與工程學系'] = {
        '119': { ...optoRules111Plus },
        '118': { ...optoRules111Plus },
        '117': { ...optoRules111Plus },
        '116': { ...optoRules111Plus },
        '115': { ...optoRules111Plus },
        '114': { ...optoRules110 }
    };
    window.DEPARTMENT_GRADUATION_RULES['光電系'] = window.DEPARTMENT_GRADUATION_RULES['光電科學與工程學系'];
})();