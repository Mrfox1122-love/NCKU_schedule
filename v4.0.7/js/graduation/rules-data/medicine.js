// ============================================================
// 🎓 醫學院 (Medicine) 各學系畢業學分規則資料庫 (生科院 schema 標準化版)
// ============================================================

(function() {
    window.DEPARTMENT_GRADUATION_RULES = window.DEPARTMENT_GRADUATION_RULES || {};

    // ------------------------------------------------------------
    // 1. 護理學系 (護理系 - 4 年制)
    // ------------------------------------------------------------
    const nursingRules = {
        targetCredits: 128,
        requiredCredits: 85,
        requiredElectiveCredits: 7,
        electiveCredits: 15,
        maxOutsideDeptElective: 6,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】必選「社會學」（2）、「心理學」（3）、「專業問題研討」（2）共 7 學分（請標記為「選修-必選」）。\n【外系選修】專業選修至少 9 學分（含必選 7 學分），外系選修至多採計 6 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['護理學系'] = {
        '119': { ...nursingRules },
        '118': { ...nursingRules },
        '117': { ...nursingRules },
        '116': { ...nursingRules },
        '115': { ...nursingRules },
        '114': { ...nursingRules }
    };
    window.DEPARTMENT_GRADUATION_RULES['護理系'] = window.DEPARTMENT_GRADUATION_RULES['護理學系'];

    // ------------------------------------------------------------
    // 2. 物理治療學系 (物治系 - 4 年制)
    // ------------------------------------------------------------
    const ptRules111Plus = {
        targetCredits: 139,
        requiredCredits: 97,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修至少 8 學分已由總選修 14 與外系上限 6 控制
        electiveCredits: 14,
        maxOutsideDeptElective: 6,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {
            bio: 2,
            '生命與健康': 2,
            '生命科學與健康': 2
        },
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】選修至少 8 學分須為本系選修，外系選修至多採計 6 學分。'
    };

    const ptRules110 = {
        targetCredits: 139,
        requiredCredits: 98,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修至少 8 學分已由總選修 13 與外系上限 5 控制
        electiveCredits: 13,
        maxOutsideDeptElective: 5,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {
            bio: 2,
            '生命與健康': 2,
            '生命科學與健康': 2
        },
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】選修至少 8 學分須為本系選修，外系選修至多採計 5 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['物理治療學系'] = {
        '119': { ...ptRules111Plus },
        '118': { ...ptRules111Plus },
        '117': { ...ptRules111Plus },
        '116': { ...ptRules111Plus },
        '115': { ...ptRules111Plus },
        '114': { ...ptRules110 }
    };
    window.DEPARTMENT_GRADUATION_RULES['物治系'] = window.DEPARTMENT_GRADUATION_RULES['物理治療學系'];

    // ------------------------------------------------------------
    // 3. 職能治療學系 (職治系 - 4 年制)
    // ------------------------------------------------------------
    const otDisallowedGeneral = [
        '社會學', '社會學概論', '普通心理學', '心理學',
        '肌力解剖與肌力訓練入門', '兒童青少年的健康', '兒童青少年健康', '身體結構與功能',
        '老化與生活綜論', '從心理學看成功老化', '全球老化與老年生活', '健康老化與高齡社會',
        '心理學與健康生活', '心理急救你我他—從心理疾病復元之生命敘事', '心理急救你我他-從心理疾病復元之生命敘事',
        '心理急救你我他', '心血管生理病理學概論', '理性與感性-大腦的功能', '理性與感性一大腦的功能', '物理治療與健康'
    ];

    const otRules114Plus = {
        targetCredits: 135,
        requiredCredits: 99,
        requiredElectiveCredits: 0,
        electiveCredits: 8,
        maxOutsideDeptElective: 8,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: otDisallowedGeneral,
        warningNote: ''
    };

    const otRules110_113 = {
        targetCredits: 135,
        requiredCredits: 99,
        requiredElectiveCredits: 0,
        electiveCredits: 8,
        maxOutsideDeptElective: 8,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: otDisallowedGeneral,
        warningNote: ''
    };

    window.DEPARTMENT_GRADUATION_RULES['職能治療學系'] = {
        '119': { ...otRules114Plus },
        '118': { ...otRules114Plus },
        '117': { ...otRules110_113 },
        '116': { ...otRules110_113 },
        '115': { ...otRules110_113 },
        '114': { ...otRules110_113 }
    };
    window.DEPARTMENT_GRADUATION_RULES['職治系'] = window.DEPARTMENT_GRADUATION_RULES['職能治療學系'];

    // ------------------------------------------------------------
    // 4. 公共衛生學系 (公衛系 - 4 年制)
    // ------------------------------------------------------------
    const phRules113Plus = {
        targetCredits: 128,
        requiredCredits: 44,
        requiredElectiveCredits: 0,  // 四大領域各至少 4 學分課表皆標「選修」，無固定單科名單，維持 0 並於文字標註
        electiveCredits: 56,
        maxOutsideDeptElective: 30,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,  // 通識依全校標準須跨至少 3 個領域（非 4 領域）
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】公衛系選修須於四大專業領域各選至少 4 學分（共 16 學分）。\n【外系選修】未列於本系課表之課程（含外系專業）須修 20～30 學分。'
    };

    const phRules110_112 = {
        targetCredits: 128,
        requiredCredits: 42,
        requiredElectiveCredits: 0,  // 四大領域各至少 4 學分課表皆標「選修」，無固定單科名單，維持 0 並於文字標註
        electiveCredits: 58,
        maxOutsideDeptElective: 30,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,  // 通識依全校標準須跨至少 3 個領域
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【備註】成大公衛系大學部自 113 學年度起設立招生，此處為舊制參考設定；實際修課認定請洽系辦確認。'
    };

    window.DEPARTMENT_GRADUATION_RULES['公共衛生學系'] = {
        '119': { ...phRules113Plus },
        '118': { ...phRules113Plus },
        '117': { ...phRules113Plus },
        '116': { ...phRules110_112 },
        '115': { ...phRules110_112 },
        '114': { ...phRules110_112 }
    };
    window.DEPARTMENT_GRADUATION_RULES['公衛系'] = window.DEPARTMENT_GRADUATION_RULES['公共衛生學系'];

    // ------------------------------------------------------------
    // 5. 醫學檢驗生物技術學系 (醫技系 - 4 年制)
    // ------------------------------------------------------------
    const mtRules111Plus = {
        targetCredits: 132,
        requiredCredits: 72,
        requiredElectiveCredits: 8,
        electiveCredits: 32,
        maxOutsideDeptElective: 10,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】必選「專題研究導論（一）」（1）、「解剖學（含實驗）」（3）、「有機化學」（2）、「專題研究」（1）、「臨床神經生理學實習」（1）共 8 學分（請標記為「選修-必選」）。\n【外系選修】自由選修 4 學分及醫／生科學院專業課程至多 6 學分，外系合計至多採計 10 學分。'
    };

    const mtRules110 = {
        targetCredits: 132,
        requiredCredits: 73,
        requiredElectiveCredits: 8,
        electiveCredits: 31,
        maxOutsideDeptElective: 10,
        studyYears: 4,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】必選「專題研究導論（一）」（1）、「解剖學（含實驗）」（3）、「有機化學」（2）、「專題研究」（1）、「臨床神經生理學實習」（1）共 8 學分（請標記為「選修-必選」）。\n【外系選修】自由選修 4 學分及醫／生科學院專業課程至多 6 學分，外系合計至多採計 10 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['醫學檢驗生物技術學系'] = {
        '119': { ...mtRules111Plus },
        '118': { ...mtRules111Plus },
        '117': { ...mtRules111Plus },
        '116': { ...mtRules111Plus },
        '115': { ...mtRules111Plus },
        '114': { ...mtRules110 }
    };
    window.DEPARTMENT_GRADUATION_RULES['醫技系'] = window.DEPARTMENT_GRADUATION_RULES['醫學檢驗生物技術學系'];

    // ------------------------------------------------------------
    // 6. 牙醫學系 (牙醫系 - 6 年制)
    // ------------------------------------------------------------
    const dentRules114Plus = {
        targetCredits: 236,
        requiredCredits: 200,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修至少 4 學分已由總選修 8 與外系上限 4 控制
        electiveCredits: 8,
        maxOutsideDeptElective: 4,
        studyYears: 6,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】選修共 8 學分，其中本系開授之選修至少須佔二分之一（4 學分），外系選修至多採計 4 學分。'
    };

    const dentRules113 = {
        targetCredits: 237,
        requiredCredits: 201,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修至少 4 學分已由總選修 8 與外系上限 4 控制
        electiveCredits: 8,
        maxOutsideDeptElective: 4,
        studyYears: 6,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】選修共 8 學分，其中本系開授之選修至少須佔二分之一（4 學分），外系選修至多採計 4 學分。'
    };

    const dentRules111_112 = {
        targetCredits: 238,
        requiredCredits: 202,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修至少 4 學分已由總選修 8 與外系上限 4 控制
        electiveCredits: 8,
        maxOutsideDeptElective: 4,
        studyYears: 6,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】選修共 8 學分，其中本系開授之選修至少須佔二分之一（4 學分），外系選修至多採計 4 學分。'
    };

    const dentRules110 = {
        targetCredits: 239,
        requiredCredits: 203,
        requiredElectiveCredits: 0,  // 無必選科目；本系選修至少 4 學分已由總選修 8 與外系上限 4 控制
        electiveCredits: 8,
        maxOutsideDeptElective: 4,
        studyYears: 6,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【系選修限制】選修共 8 學分，其中本系開授之選修至少須佔二分之一（4 學分），外系選修至多採計 4 學分。'
    };

    window.DEPARTMENT_GRADUATION_RULES['牙醫學系'] = {
        '119': { ...dentRules114Plus },
        '118': { ...dentRules114Plus },
        '117': { ...dentRules113 },
        '116': { ...dentRules111_112 },
        '115': { ...dentRules111_112 },
        '114': { ...dentRules110 }
    };
    window.DEPARTMENT_GRADUATION_RULES['牙醫系'] = window.DEPARTMENT_GRADUATION_RULES['牙醫學系'];

    // ------------------------------------------------------------
    // 7. 藥學系 (藥學系 - 6 年制)
    // ------------------------------------------------------------
    const pharmacyDisallowedGeneral = [
        '日常生活中的微生物',
        '身體結構與功能',
        '心血管生理病理學概論',
        '醫學與健康',
        '生命科學概論',
        '生活中的毒物',
        '應用統計',
        '中醫食療',
        '這樣吃藥才正確',
        '當代生物醫學:了解癌症, 免疫, 及老化',
        '當代生物醫學:了解癌症、免疫、及老化',
        '當代生物醫學',
        '界面化學的生活應用',
        '兒童青少年的健康',
        '兒童青少年健康',
        '檢驗醫學概論',
        '基因密碼'
    ];

    const pharmacyRules = {
        targetCredits: 171,
        // 必修以課程地圖必修科目表合計 135 學分為準；畢業總學分 171 不變，專業選修相應調為 8 學分
        requiredCredits: 135,
        requiredElectiveCredits: 1,  // 必選「生物製劑」1 學分
        electiveCredits: 8,
        maxOutsideDeptElective: 0,
        studyYears: 6,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: pharmacyDisallowedGeneral,
        warningNote: '【必選課程】必選「生物製劑」（1 學分，請標記為「選修-必選」）。\n【備註】系網課程概要載明必修 133／選修 10（合計 171 學分），本系統依課程地圖逐科加總計為必修 135／選修 8，實際選修與外系認列請以藥學系最新必修表為準。'
    };

    window.DEPARTMENT_GRADUATION_RULES['藥學系'] = {
        '119': { ...pharmacyRules },
        '118': { ...pharmacyRules },
        '117': { ...pharmacyRules },
        '116': { ...pharmacyRules },
        '115': { ...pharmacyRules },
        '114': { ...pharmacyRules }
    };
    window.DEPARTMENT_GRADUATION_RULES['藥學'] = window.DEPARTMENT_GRADUATION_RULES['藥學系'];

    // ------------------------------------------------------------
    // 8. 醫學系 (醫學系 - 6 年制)
    // ------------------------------------------------------------
    const medicineRules = {
        targetCredits: 218,
        requiredCredits: 170,
        requiredElectiveCredits: 0,  // 醫學人文類至少 8 學分課表皆標「選修」，無固定單科名單，維持 0 並於文字標註
        electiveCredits: 20,
        maxOutsideDeptElective: 4,
        studyYears: 6,
        requiredGeneralDomainsCount: 0,
        excludedGeneralDomains: [],
        generalDomainCaps: {},
        diversityExcludedDomains: [],
        disallowedGeneralCourses: [],
        warningNote: '【必選課程】選修 20 學分須含「醫學人文」類課程至少 8 學分。\n【外系選修】外系選修至多採計 4 學分。\n【通識規定】領域通識須含「生命倫理學」與「公民素養與社會」。'
    };

    window.DEPARTMENT_GRADUATION_RULES['醫學系'] = {
        '119': { ...medicineRules },
        '118': { ...medicineRules },
        '117': { ...medicineRules },
        '116': { ...medicineRules },
        '115': { ...medicineRules },
        '114': { ...medicineRules }
    };
    window.DEPARTMENT_GRADUATION_RULES['醫學'] = window.DEPARTMENT_GRADUATION_RULES['醫學系'];
})();