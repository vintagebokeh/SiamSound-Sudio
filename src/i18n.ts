import { UiLanguage } from './types';

export const copy: Record<
  UiLanguage,
  {
    brand: string;
    tabs: {
      stt: string;
      dashboard: string;
      tts: string;
      api: string;
      admin: string;
    };
    langToggle: string;
    sidebar: {
      title: string;
      searchPlaceholder: string;
      filterAll: string;
      filterNeedsReview: string;
      filterVerified: string;
      emptyTitle: string;
      emptyDesc: string;
      segmentsUnit: string;
      deleteConfirm: string;
    };
    stt: {
      heading: string;
      subheading: string;
      inputUpload: string;
      inputMic: string;
      inputUrl: string;
      modeLabel: string;
      modes: {
        diarize: string;
        standard: string;
        clean_thai: string;
      };
      langHintLabel: string;
      langHints: {
        thEn: string;
        thOnly: string;
        enOnly: string;
      };
      dropzoneTitle: string;
      dropzoneSubtitle: string;
      dropzoneLimit: string;
      selectFileBtn: string;
      transcribingBtn: string;
      micReadyTitle: string;
      micReadyDesc: string;
      micStartBtn: string;
      micStopBtn: string;
      micListening: string;
      micConnecting: string;
      micSavedNote: string;
      urlTitle: string;
      urlDesc: string;
      urlPlaceholder: string;
      urlSubmitBtn: string;
      urlProcessing: string;
      urlPlatformsHint: string;
      urlCookiesToggle: string;
      urlCookiesHint: string;
      urlCookiesFileBtn: string;
      urlCookiesClear: string;
      urlCookiesLoaded: string;
      playbackTitle: string;
      goToReviewBtn: string;
      aiEnhanceBtn: string;
      aiEnhancing: string;
      addSegmentBtn: string;
      emptySessionTitle: string;
      emptySessionDesc: string;
      speakerPlaceholder: string;
      textPlaceholder: string;
    };
    dashboard: {
      heading: string;
      subheading: string;
      kpis: {
        totalJobs: string;
        totalDuration: string;
        totalWords: string;
        verifiedRatio: string;
      };
      queueTitle: string;
      cols: {
        title: string;
        source: string;
        duration: string;
        words: string;
        status: string;
        exports: string;
      };
      statusNeedsReview: string;
      statusVerified: string;
      sourceUpload: string;
      sourceMic: string;
      sourceUrl: string;
      markVerified: string;
      markNeedsReview: string;
      qaSectionTitle: string;
      runProofreadBtn: string;
      runningProofread: string;
      acceptAllProofread: string;
      acceptOne: string;
      rawLabel: string;
      proofreadLabel: string;
      findReplaceTitle: string;
      findPlaceholder: string;
      replacePlaceholder: string;
      replaceAllBtn: string;
      replacedToast: string;
      speakerBatchTitle: string;
      renameBtn: string;
      summaryTitle: string;
      overviewLabel: string;
      keyPointsLabel: string;
      actionItemsLabel: string;
      noSummaryYet: string;
      previewSectionTitle: string;
      exportSettings: {
        docTitle: string;
        includeTimestamps: string;
        includeSpeakers: string;
        includeSummary: string;
        useProofread: string;
      };
      exportBtns: {
        txt: string;
        srt: string;
        docx: string;
        pdf: string;
        printPdf: string;
        exporting: string;
      };
      sendToTtsBtn: string;
      noSessionSelected: string;
      goToSttBtn: string;
    };
    tts: {
      heading: string;
      subheading: string;
      modeSingle: string;
      modeDialogue: string;
      titleLabel: string;
      titlePlaceholder: string;
      voiceLabel: string;
      secondaryVoiceLabel: string;
      styleLabel: string;
      stylePlaceholder: string;
      speaker1Label: string;
      speaker2Label: string;
      scriptLabel: string;
      scriptPlaceholder: string;
      secondaryScriptLabel: string;
      secondaryScriptPlaceholder: string;
      cuesHint: string;
      generateBtn: string;
      generating: string;
      savedClipsTitle: string;
      emptyClips: string;
      downloadWav: string;
    };
    api: {
      heading: string;
      subheading: string;
      checkBtn: string;
      checkingBtn: string;
      statusService: string;
      statusGemini: string;
      statusAuth: string;
      mcpToolsDiscovered: string;
      restSectionTitle: string;
      purposeCol: string;
      endpoints: {
        health: string;
        transcribeUrl: string;
        transcribeFile: string;
        analyze: string;
        tts: string;
        mcp: string;
      };
      curlExampleTitle: string;
      mcpConfigTitle: string;
      mcpStdioLabel: string;
      copy: string;
      copied: string;
    };
    auth: {
      signInBtn: string;
      signingIn: string;
      signOutBtn: string;
      gateTitle: string;
      gateSubtitle: string;
      featureSync: string;
      featureIsolation: string;
      featureQuota: string;
      suspendedTitle: string;
      suspendedDesc: string;
      importLocalBanner: string;
      importLocalBtn: string;
      importingLocal: string;
      importedToast: string;
      myQuotaLabel: string;
      requestsUnit: string;
      tokensUnit: string;
      systemStatusLabel: string;
      systemHealthy: string;
      systemNearLimit: string;
      systemFull: string;
      cloudAudioMissingNote: string;
    };
    admin: {
      heading: string;
      subheading: string;
      dateLabel: string;
      tierNoticeTitle: string;
      tierNoticeBody: string;
      openAiStudioLink: string;
      kpis: {
        systemTokens: string;
        systemMinutes: string;
        systemRequests: string;
        activeMembers: string;
        rateLimitHits: string;
      };
      memberUsageTitle: string;
      memberUsageDesc: string;
      cols: {
        member: string;
        roleStatus: string;
        todayRequests: string;
        todayAudio: string;
        todayTokens: string;
        dailyCap: string;
        allTime: string;
        actions: string;
      };
      configTitle: string;
      configDesc: string;
      presetsLabel: string;
      tierNameLabel: string;
      sysTokensLabel: string;
      sysMinsLabel: string;
      sysReqsLabel: string;
      defTokLabel: string;
      defMinLabel: string;
      defReqLabel: string;
      alertPctLabel: string;
      saveConfigBtn: string;
      savingConfig: string;
      savedConfigToast: string;
      logsTitle: string;
      emptyLogs: string;
      suspendBtn: string;
      activateBtn: string;
      makeAdminBtn: string;
      makeMemberBtn: string;
      saveLimitsBtn: string;
      defaultHint: string;
      modelsSectionTitle: string;
      modelsSectionDesc: string;
      verifyModelsBtn: string;
      verifyingModels: string;
      verifiedModelsSummary: string;
      pipelineCol: string;
      activeModelCol: string;
      tierCol: string;
      todayUsageCol: string;
      keyStatusCol: string;
      tierFreeBadge: string;
      tierPaidBadge: string;
      keyAvailable: string;
      keyFallbackNote: string;
      keyNotChecked: string;
      pipelines: {
        sttModel: string;
        youtubeModel: string;
        analysisModel: string;
        liveModel: string;
        ttsModel: string;
      };
      modelBreakdownTitle: string;
      noModelUsageYet: string;
      modelSelectorTitle: string;
      modelSelectorHint: string;
      paidModelWarning: string;
      fallbackProtectionNote: string;
    };
    common: {
      errorTitle: string;
      dismiss: string;
      secondsUnit: string;
      minutesUnit: string;
      wordsUnit: string;
      delete: string;
      download: string;
      now: string;
    };
  }
> = {
  th: {
    brand: 'SiamSound Studio v2.0',
    tabs: {
      stt: 'ถอดเสียงพูด',
      dashboard: 'แดชบอร์ดตรวจสอบ & Export',
      tts: 'แปลงข้อความเป็นเสียง',
      api: 'API & MCP',
      admin: 'แอดมิน & เครดิต',
    },
    langToggle: 'TH / EN',
    sidebar: {
      title: 'คลังงานถอดเสียง',
      searchPlaceholder: 'ค้นหาชื่องานหรือข้อความ...',
      filterAll: 'ทั้งหมด',
      filterNeedsReview: 'รอตรวจสอบ',
      filterVerified: 'ตรวจแล้ว',
      emptyTitle: 'ยังไม่มีประวัติงานในบัญชีนี้',
      emptyDesc: 'อัปโหลดไฟล์เสียง ดึงจากลิงก์ หรืออัดไมค์สด งานจะถูกซิงก์เก็บในบัญชีคลาวด์ของคุณอัตโนมัติ',
      segmentsUnit: 'ช่วงเสียง',
      deleteConfirm: 'ลบงานนี้',
    },
    stt: {
      heading: 'ถอดเสียงภาษาไทยเป็นข้อความ',
      subheading: 'รองรับภาษาไทยคำทับศัพท์อังกฤษ แยกผู้พูดพร้อมประทับเวลาอัตโนมัติ',
      inputUpload: 'อัปโหลดไฟล์เสียง / วิดีโอ',
      inputMic: 'บันทึกเสียงสด (Live Mic)',
      inputUrl: 'ลิงก์คลิป / เสียง (URL)',
      modeLabel: 'โหมดการถอดเสียง',
      modes: {
        diarize: 'แยกผู้พูด + ประทับเวลา',
        standard: 'ถอดเสียงตามคำพูดจริง',
        clean_thai: 'จัดรูปประโยคภาษาไทยสวยงาม',
      },
      langHintLabel: 'ภาษาหลักในเสียง',
      langHints: {
        thEn: 'ไทย + อังกฤษ (อัตโนมัติ)',
        thOnly: 'ภาษาไทยเป็นหลัก',
        enOnly: 'ภาษาอังกฤษเป็นหลัก',
      },
      dropzoneTitle: 'ลากไฟล์เสียงมาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์',
      dropzoneSubtitle: 'รองรับ MP3, WAV, M4A, WebM, OGG, AAC และ MP4',
      dropzoneLimit: 'ขนาดไฟล์สูงสุด 25 MB ต่อครั้ง',
      selectFileBtn: 'เลือกไฟล์จากเครื่อง',
      transcribingBtn: 'กำลังถอดเสียงด้วย AI...',
      micReadyTitle: 'ถอดเสียงสดจากไมโครโฟนแบบเรียลไทม์',
      micReadyDesc: 'ระบบจะแสดงข้อความระหว่างพูดทันที พร้อมบันทึกเสียงเก็บไว้เปิดทวนซ้ำในหน้าตรวจสอบ',
      micStartBtn: 'เริ่มบันทึกเสียงสด',
      micStopBtn: 'หยุดบันทึกและบันทึกงาน',
      micListening: 'กำลังรับเสียงและถอดข้อความสด...',
      micConnecting: 'กำลังเชื่อมต่อไมโครโฟน...',
      micSavedNote: 'บันทึกไฟล์เสียงจากการอัดสดเรียบร้อยแล้ว',
      urlTitle: 'ดึงเสียงจากลิงก์วิดีโอหรือคลิปเสียง (ไม่ต้องอัปโหลดไฟล์เข้าเครื่อง)',
      urlDesc: 'วางลิงก์ YouTube, TikTok, Facebook, X หรือไฟล์เสียงตรง ระบบจะสกัดเฉพาะเสียงด้วย yt-dlp บนเซิร์ฟเวอร์แล้วถอดข้อความให้ทันที',
      urlPlaceholder: 'https://www.youtube.com/watch?v=... หรือลิงก์วิดีโอ/เสียงอื่นๆ',
      urlSubmitBtn: 'ดึงเสียงและถอดข้อความ',
      urlProcessing: 'กำลังสกัดเสียงจากลิงก์และถอดข้อความ (ไฟล์ยาวอาจใช้เวลาสักครู่)...',
      urlPlatformsHint: 'รองรับ YouTube, TikTok, Facebook, Instagram, X, SoundCloud และลิงก์ MP3/MP4 ตรง',
      urlCookiesToggle: 'ตัวเลือกเพิ่มเติม: แนบ cookies.txt (สำหรับคลิป YouTube ที่ติดตรวจจับบอท)',
      urlCookiesHint: 'ใช้เฉพาะกรณี YouTube แจ้ง "Sign in to confirm you\'re not a bot" ระบบจะใช้สกัดเสียงครั้งเดียวแล้วลบทิ้งทันที',
      urlCookiesFileBtn: 'เลือกไฟล์ cookies.txt',
      urlCookiesClear: 'ล้าง Cookies',
      urlCookiesLoaded: 'แนบ cookies.txt พร้อมใช้งานแล้ว',
      playbackTitle: 'เครื่องเล่นเสียงอ้างอิง',
      goToReviewBtn: 'ไปหน้าตรวจสอบ & Export',
      aiEnhanceBtn: 'สรุปใจความ & เกลาภาษาไทย',
      aiEnhancing: 'กำลังวิเคราะห์และตรวจคำไทย...',
      addSegmentBtn: 'เพิ่มช่วงข้อความ',
      emptySessionTitle: 'เริ่มถอดเสียงแรกของคุณ',
      emptySessionDesc: 'เลือกอัปโหลดไฟล์หรือกดอัดเสียงสดด้านบน ข้อความที่ถอดได้จะปรากฏที่นี่เพื่อแก้ไขและคลิกข้ามไปยังช่วงเวลาในเสียงได้ทันที',
      speakerPlaceholder: 'ชื่อผู้พูด',
      textPlaceholder: 'พิมพ์ข้อความ...',
    },
    dashboard: {
      heading: 'แดชบอร์ดการแปลงและตรวจสอบก่อน Export',
      subheading: 'ตรวจสอบสถิติ เปรียบเทียบคำผิดภาษาไทย แทนที่คำเฉพาะ และพรีวิวเอกสารก่อนส่งออกเป็น Word, PDF หรือ Text',
      kpis: {
        totalJobs: 'งานถอดเสียงทั้งหมด',
        totalDuration: 'ความยาวเสียงรวม',
        totalWords: 'จำนวนคำทั้งหมด',
        verifiedRatio: 'ผ่านการตรวจสอบแล้ว',
      },
      queueTitle: 'รายการงานแปลงเสียงในเครื่อง',
      cols: {
        title: 'ชื่องาน',
        source: 'แหล่งที่มา',
        duration: 'ความยาว',
        words: 'จำนวนคำ',
        status: 'สถานะตรวจสอบ',
        exports: 'ส่งออกล่าสุด',
      },
      statusNeedsReview: 'รอตรวจสอบ',
      statusVerified: 'ตรวจสอบแล้ว',
      sourceUpload: 'อัปโหลดไฟล์',
      sourceMic: 'ไมค์สด',
      sourceUrl: 'ลิงก์ URL',
      markVerified: 'ยืนยันความถูกต้องแล้ว',
      markNeedsReview: 'กลับเป็นรอตรวจสอบ',
      qaSectionTitle: '1. ตรวจสอบและเกลาภาษาไทย (QA)',
      runProofreadBtn: 'ให้ AI ตรวจคำไทย & สรุปใจความ',
      runningProofread: 'กำลังตรวจแก้คำไทยและสรุป...',
      acceptAllProofread: 'ใช้ข้อความที่เกลาแล้วทั้งหมด',
      acceptOne: 'ใช้คำนี้',
      rawLabel: 'ข้อความดิบจากเสียง',
      proofreadLabel: 'ข้อความที่ AI เกลาแล้ว',
      findReplaceTitle: 'ค้นหาและแทนที่คำเฉพาะ',
      findPlaceholder: 'คำที่ต้องการค้นหา...',
      replacePlaceholder: 'แทนที่ด้วยคำว่า...',
      replaceAllBtn: 'แทนที่ทั้งหมด',
      replacedToast: 'แทนที่คำเรียบร้อยแล้ว',
      speakerBatchTitle: 'เปลี่ยนชื่อผู้พูดทั้งเอกสาร',
      renameBtn: 'เปลี่ยนชื่อ',
      summaryTitle: 'บทสรุปใจความสำคัญ (AI Summary)',
      overviewLabel: 'ภาพรวม',
      keyPointsLabel: 'ประเด็นสำคัญ',
      actionItemsLabel: 'สิ่งที่ต้องดำเนินการต่อ',
      noSummaryYet: 'ยังไม่มีบทสรุป กดปุ่ม "ให้ AI ตรวจคำไทย & สรุปใจความ" เพื่อสร้างอัตโนมัติ',
      previewSectionTitle: '2. พรีวิวเอกสารและส่งออก (Export)',
      exportSettings: {
        docTitle: 'หัวข้อเอกสาร',
        includeTimestamps: 'แสดงเวลา (Timestamp)',
        includeSpeakers: 'แสดงชื่อผู้พูด',
        includeSummary: 'แนบบทสรุปใจความสำคัญ',
        useProofread: 'ใช้ข้อความที่เกลาภาษาไทยแล้ว (ถ้ามี)',
      },
      exportBtns: {
        txt: 'ส่งออก .TXT',
        srt: 'ส่งออก .SRT',
        docx: 'ส่งออก Word (.DOCX)',
        pdf: 'ดาวน์โหลด .PDF',
        printPdf: 'พิมพ์ / PDF (เวกเตอร์)',
        exporting: 'กำลังสร้างไฟล์...',
      },
      sendToTtsBtn: 'ส่งข้อความไปอ่านเป็นเสียง (TTS)',
      noSessionSelected: 'ยังไม่มีงานที่เลือกสำหรับตรวจสอบ',
      goToSttBtn: 'กลับไปหน้าถอดเสียง',
    },
    tts: {
      heading: 'แปลงข้อความเป็นเสียงพูด (Text-to-Speech)',
      subheading: 'เครื่องมือเสริมสำหรับอ่านสคริปต์ภาษาไทยหรือบทสนทนา 2 ผู้พูดด้วยเสียงที่เป็นธรรมชาติ',
      modeSingle: 'เสียงผู้บรรยายเดี่ยว',
      modeDialogue: 'บทสนทนา 2 ผู้พูด (Podcast)',
      titleLabel: 'ชื่อคลิปเสียง',
      titlePlaceholder: 'เช่น สรุปข่าวประจำวัน หรือ สคริปต์วิดีโอ',
      voiceLabel: 'เลือกโทนเสียงหลัก',
      secondaryVoiceLabel: 'เลือกโทนเสียงผู้พูดคนที่ 2',
      styleLabel: 'คำสั่งสไตล์การพูด (Style Prompt)',
      stylePlaceholder: 'เช่น น้ำเสียงอบอุ่น ชัดเจน เหมือนผู้ประกาศข่าว',
      speaker1Label: 'ชื่อผู้พูด 1',
      speaker2Label: 'ชื่อผู้พูด 2',
      scriptLabel: 'ข้อความสำหรับสร้างเสียง',
      scriptPlaceholder: 'พิมพ์ข้อความภาษาไทยหรืออังกฤษที่ต้องการให้ AI อ่าน...',
      secondaryScriptLabel: 'บทพูดของผู้พูดคนที่ 2',
      secondaryScriptPlaceholder: 'พิมพ์บทตอบโต้ของผู้พูดคนที่ 2...',
      cuesHint: 'สามารถแทรกอารมณ์เสียงได้ เช่น <breath>, <laugh>, <gasp>, |yeah|, |mhm|',
      generateBtn: 'สร้างไฟล์เสียง WAV',
      generating: 'กำลังสังเคราะห์เสียงพูด...',
      savedClipsTitle: 'คลิปเสียงที่สร้างไว้ในเครื่อง',
      emptyClips: 'ยังไม่มีคลิปเสียงที่สร้างไว้ ลองพิมพ์ข้อความแล้วกดสร้างได้เลย',
      downloadWav: 'ดาวน์โหลด .WAV',
    },
    api: {
      heading: 'REST API & MCP Server (สำหรับเชื่อมต่อภายนอก)',
      subheading: 'เรียกใช้งานระบบถอดเสียงจากลิงก์ด้วย yt-dlp, เกลาภาษาไทย และ TTS ผ่าน REST API (/api/v1/*) หรือเชื่อมต่อ AI Agent ผ่านโปรโตคอล MCP (/mcp)',
      checkBtn: 'ทดสอบสถานะ API & MCP',
      checkingBtn: 'กำลังตรวจสอบ...',
      statusService: 'สถานะบริการ',
      statusGemini: 'คีย์ Gemini',
      statusAuth: 'การยืนยันตัวตน API',
      mcpToolsDiscovered: 'เครื่องมือ MCP ที่พร้อมใช้งาน',
      restSectionTitle: 'รายการ Endpoints (REST API v1 & MCP)',
      purposeCol: 'หน้าที่การทำงาน',
      endpoints: {
        health: 'ตรวจสอบสถานะระบบ, Gemini Key, yt-dlp และ ffmpeg',
        transcribeUrl: 'ส่งลิงก์คลิป/เสียงให้ yt-dlp สกัดเสียงและถอดข้อความ (JSON/TXT/SRT)',
        transcribeFile: 'อัปโหลดไฟล์เสียงตรงผ่าน Multipart form-data เพื่อถอดข้อความ',
        analyze: 'ตรวจแก้คำผิดภาษาไทยและสร้างบทสรุปใจความสำคัญ',
        tts: 'แปลงข้อความเป็นเสียงพูดไฟล์ WAV (JSON base64 หรือไฟล์ WAV ตรง)',
        mcp: 'MCP Server (JSON-RPC 2.0 Streamable HTTP) สำหรับ Claude / Cursor / Agent',
      },
      curlExampleTitle: 'ตัวอย่างเรียกใช้ REST API (cURL)',
      mcpConfigTitle: 'ตั้งค่า MCP Client (Streamable HTTP)',
      mcpStdioLabel: 'หรือเชื่อมต่อแบบ Local Stdio (mcp-server.ts)',
      copy: 'คัดลอก',
      copied: 'คัดลอกแล้ว',
    },
    auth: {
      signInBtn: 'เข้าสู่ระบบด้วย Google',
      signingIn: 'กำลังเข้าสู่ระบบ...',
      signOutBtn: 'ออกจากระบบ',
      gateTitle: 'เข้าสู่ระบบสมาชิก SiamSound Studio v2.0',
      gateSubtitle: 'ซิงก์ประวัติงานถอดเสียงข้ามทุกอุปกรณ์ แยกข้อมูลส่วนตัวเป็นรายบุคคล และติดตามโควตาการใช้งานประจำวัน',
      featureSync: 'ซิงก์บทถอดเสียง คำแก้ไข และบทสรุปขึ้น Cloud อัตโนมัติ เปิดเครื่องไหนงานก็อยู่ครบ',
      featureIsolation: 'ระบบบัญชีสมาชิกแยกข้อมูลเป็นส่วนตัว 100% ไม่มีใครเห็นงานข้ามบัญชี',
      featureQuota: 'ตรวจสอบเครดิต/โควตาการใช้งานรายวันแบบเรียลไทม์ พร้อมระบบบริหารจัดการสำหรับ Admin',
      suspendedTitle: 'บัญชีนี้ถูกระงับการใช้งานชั่วคราว',
      suspendedDesc: 'ผู้ดูแลระบบได้ปิดสิทธิ์การส่งงานใหม่ชั่วคราว คุณยังสามารถเปิดดูและ Export งานเก่าของคุณได้ หรือติดต่อผู้ดูแลระบบ (vintagebokeh@gmail.com)',
      importLocalBanner: 'พบประวัติงานเดิมในเครื่องนี้จากเวอร์ชันก่อนหน้า ต้องการนำเข้าสู่บัญชีคลาวด์ของคุณไหม?',
      importLocalBtn: 'นำเข้างานเก่าขึ้นคลาวด์',
      importingLocal: 'กำลังนำเข้า...',
      importedToast: 'นำเข้างานขึ้นบัญชีคลาวด์เรียบร้อยแล้ว',
      myQuotaLabel: 'โควตาวันนี้ของคุณ',
      requestsUnit: 'ครั้ง',
      tokensUnit: 'Token',
      systemStatusLabel: 'เครดิตระบบวันนี้',
      systemHealthy: 'พร้อมใช้งาน',
      systemNearLimit: 'ใกล้เต็มเพดาน',
      systemFull: 'ครบเพดานวันนี้แล้ว',
      cloudAudioMissingNote: 'ซิงก์ข้อความข้ามเครื่องแล้ว (ไฟล์เสียงต้นฉบับเก็บไว้เฉพาะเครื่องที่อัปโหลด)',
    },
    admin: {
      heading: 'ศูนย์ควบคุมแอดมิน & บริหารเครดิตรายวัน',
      subheading: 'ตรวจสอบยอดใช้ Token, นาทีเสียง และจำนวนคำขอของระบบตามงบ Tier ประจำวัน พร้อมดูยอดรายบุคคลและกำหนดสิทธิ์สมาชิก',
      dateLabel: 'เลือกวันที่ดูข้อมูล (เวลาไทย)',
      tierNoticeTitle: 'หมายเหตุเรื่องการนับเครดิต Gemini API & Tier',
      tierNoticeBody: 'Gemini API ไม่ได้เปิด API ให้ดึงยอดโควตาคงเหลือของ Tier ออกมาโดยตรง ระบบนี้จึงวัดผลแม่นยำจาก usageMetadata (Prompt + Output Tokens จริงทุกคำขอ), นาทีเสียง และรหัส 429 บนเซิร์ฟเวอร์ เทียบกับงบประมาณ Tier ที่แอดมินตั้งค่าไว้',
      openAiStudioLink: 'เปิดเช็ก Rate Limits จริงใน Google AI Studio',
      kpis: {
        systemTokens: 'Token ระบบวันนี้',
        systemMinutes: 'นาทีเสียงรวมวันนี้',
        systemRequests: 'คำขอ API วันนี้',
        activeMembers: 'สมาชิกที่ใช้ / แจ้งเตือน 429',
        rateLimitHits: 'ติดลิมิต 429',
      },
      memberUsageTitle: 'ตารางสมาชิก & ยอดใช้งานประจำวัน ("วันนี้ใครใช้ไปบ้าง")',
      memberUsageDesc: 'ตรวจสอบการใช้งานรายคน ปรับโควตารายบุคคล (ใส่ 0 เพื่อใช้ค่ามาตรฐานระบบ) หรือระงับสิทธิ์ชั่วคราว',
      cols: {
        member: 'สมาชิก',
        roleStatus: 'สิทธิ์ / สถานะ',
        todayRequests: 'งานวันนี้',
        todayAudio: 'เสียงวันนี้',
        todayTokens: 'Token วันนี้',
        dailyCap: 'กำหนดเพดานรายวัน',
        allTime: 'สะสมทั้งหมด',
        actions: 'จัดการสิทธิ์',
      },
      configTitle: 'ตั้งค่า API Tier และงบประมาณรายวัน',
      configDesc: 'กำหนดเพดานรวมของระบบตามแพ็กเกจ Gemini API ที่ถืออยู่ และโควตาเริ่มต้นสำหรับสมาชิกแต่ละคน',
      presetsLabel: 'เลือกค่าตั้งต้นตาม Tier:',
      tierNameLabel: 'ชื่อแพ็กเกจ / Tier ปัจจุบัน',
      sysTokensLabel: 'งบ Token ระบบรวม / วัน',
      sysMinsLabel: 'งบนาทีเสียงระบบรวม / วัน',
      sysReqsLabel: 'จำนวนคำขอระบบรวม / วัน',
      defTokLabel: 'โควตา Token เริ่มต้นต่อคน / วัน',
      defMinLabel: 'โควตานาทีเสียงเริ่มต้นต่อคน / วัน',
      defReqLabel: 'จำนวนคำขอเริ่มต้นต่อคน / วัน',
      alertPctLabel: 'แจ้งเตือนเมื่อใช้ถึง (%)',
      saveConfigBtn: 'บันทึกการตั้งค่า Tier & โควตา',
      savingConfig: 'กำลังบันทึก...',
      savedConfigToast: 'บันทึกการตั้งค่างบประมาณระบบเรียบร้อยแล้ว',
      logsTitle: 'บันทึกการเรียกใช้งาน API ล่าสุด (Audit Log)',
      emptyLogs: 'ยังไม่มีประวัติการเรียกใช้ API ในวันที่เลือก',
      suspendBtn: 'ระงับสิทธิ์',
      activateBtn: 'เปิดใช้งาน',
      makeAdminBtn: 'ตั้งเป็น Admin',
      makeMemberBtn: 'ลดเป็น Member',
      saveLimitsBtn: 'บันทึกโควตา',
      defaultHint: '0 = ใช้ค่ามาตรฐาน',
      modelsSectionTitle: 'โมเดล Gemini ที่ใช้งานอยู่ในระบบ & ยอดใช้รายโมเดล',
      modelsSectionDesc: 'ตรวจสอบโมเดลหลักที่ระบบกำลังส่งงานในแต่ละฟีเจอร์ พร้อมสลับปรับแต่งตามแพลน (Free / Tier 1 / Tier 2) ได้ทันที',
      verifyModelsBtn: 'เช็กสิทธิ์โมเดลกับ API Key',
      verifyingModels: 'กำลังตรวจสอบ API Key...',
      verifiedModelsSummary: 'พบโมเดล Gemini ที่คีย์นี้เรียกใช้ได้',
      pipelineCol: 'ฟีเจอร์ / ระบบงาน',
      activeModelCol: 'โมเดลหลักที่กำลังใช้',
      tierCol: 'แพลนที่รองรับ',
      todayUsageCol: 'ยอดใช้งานวันนี้',
      keyStatusCol: 'สถานะบน API Key',
      tierFreeBadge: 'Free / Paid',
      tierPaidBadge: 'Paid Tier',
      keyAvailable: 'พร้อมใช้งาน',
      keyFallbackNote: 'ไม่พบในรายการคีย์ (จะสลับสำรอง)',
      keyNotChecked: 'ยังไม่เช็กคีย์',
      pipelines: {
        sttModel: 'ถอดเสียงไฟล์ & ลิงก์ (STT)',
        youtubeModel: 'ดึงเสียง YouTube สำรองตรง',
        analysisModel: 'เกลาภาษาไทย & สรุปใจความ',
        liveModel: 'ถอดเสียงสด Live Mic',
        ttsModel: 'แปลงข้อความเป็นเสียง (TTS)',
      },
      modelBreakdownTitle: 'สถิติการใช้งานแยกตามโมเดลจริงที่ถูกเรียกในวันนี้',
      noModelUsageYet: 'ยังไม่มีการเรียกใช้โมเดลในวันที่เลือก',
      modelSelectorTitle: 'เลือกโมเดลตามแพลนและแยกตามฟีเจอร์',
      modelSelectorHint: 'กดปุ่มแพลนด้านบนเพื่อสลับชุดโมเดลแนะนำอัตโนมัติ หรือปรับเลือกโมเดลรายฟีเจอร์เองได้',
      paidModelWarning: 'มีการเลือกโมเดลระดับ Paid Tier (เช่น Pro / Gemini 4 Neon) ซึ่งต้องใช้ API Key ที่ผูก Billing แล้ว หากคีย์ปัจจุบันไม่รองรับ เซิร์ฟเวอร์จะสลับไปโมเดลสำรองให้อัตโนมัติ',
      fallbackProtectionNote: 'ระบบมี Fallback Chain ป้องกันงานสะดุดอัตโนมัติหากโมเดลหลักติด 429 หรือ 503',
    },
    common: {
      errorTitle: 'เกิดข้อผิดพลาด',
      dismiss: 'ปิด',
      secondsUnit: 'วินาที',
      minutesUnit: 'นาที',
      wordsUnit: 'คำ',
      delete: 'ลบ',
      download: 'ดาวน์โหลด',
      now: 'เมื่อสักครู่',
    },
  },
  en: {
    brand: 'SiamSound Studio v2.0',
    tabs: {
      stt: 'Speech to Text',
      dashboard: 'Review & Export Dashboard',
      tts: 'Text to Speech',
      api: 'API & MCP',
      admin: 'Admin & Quotas',
    },
    langToggle: 'TH / EN',
    sidebar: {
      title: 'Transcript Library',
      searchPlaceholder: 'Search titles or transcript text...',
      filterAll: 'All',
      filterNeedsReview: 'Needs Review',
      filterVerified: 'Verified',
      emptyTitle: 'No saved transcripts in this account',
      emptyDesc: 'Upload an audio file, paste a URL, or use Live Mic. Transcripts sync automatically across your devices.',
      segmentsUnit: 'segments',
      deleteConfirm: 'Delete session',
    },
    stt: {
      heading: 'Thai-First Speech to Text',
      subheading: 'High-accuracy Thai and English code-switching transcription with speaker labels and timestamps',
      inputUpload: 'Upload Audio / Video',
      inputMic: 'Live Microphone',
      inputUrl: 'Video / Audio URL',
      modeLabel: 'Transcription Mode',
      modes: {
        diarize: 'Speaker Diarization + Timestamps',
        standard: 'Standard Verbatim',
        clean_thai: 'Clean Thai Punctuation',
      },
      langHintLabel: 'Primary Language',
      langHints: {
        thEn: 'Thai + English (Auto)',
        thOnly: 'Thai Primary',
        enOnly: 'English Primary',
      },
      dropzoneTitle: 'Drag & drop an audio file here, or click to browse',
      dropzoneSubtitle: 'Supports MP3, WAV, M4A, WebM, OGG, AAC, and MP4',
      dropzoneLimit: 'Maximum file size 25 MB',
      selectFileBtn: 'Choose Audio File',
      transcribingBtn: 'Transcribing audio...',
      micReadyTitle: 'Real-Time Live Microphone Transcription',
      micReadyDesc: 'Live captions stream as you speak while recording audio locally for playback review.',
      micStartBtn: 'Start Live Recording',
      micStopBtn: 'Stop & Save Transcript',
      micListening: 'Listening and transcribing live...',
      micConnecting: 'Connecting microphone stream...',
      micSavedNote: 'Live mic audio saved for playback',
      urlTitle: 'Transcribe Directly from Video or Audio URL (No Local Upload Needed)',
      urlDesc: 'Paste a YouTube, TikTok, Facebook, X, or direct media link. The server extracts speech audio via yt-dlp and transcribes it automatically.',
      urlPlaceholder: 'https://www.youtube.com/watch?v=... or any supported media URL',
      urlSubmitBtn: 'Fetch Audio & Transcribe',
      urlProcessing: 'Extracting audio from URL and transcribing...',
      urlPlatformsHint: 'Supports YouTube, TikTok, Facebook, Instagram, X, SoundCloud & direct MP3/MP4 URLs',
      urlCookiesToggle: 'Advanced: Attach cookies.txt (if YouTube triggers Bot Check)',
      urlCookiesHint: 'Only needed when YouTube asks to confirm you are not a bot. Used once on the server and deleted immediately.',
      urlCookiesFileBtn: 'Upload cookies.txt',
      urlCookiesClear: 'Clear Cookies',
      urlCookiesLoaded: 'cookies.txt attached for this request',
      playbackTitle: 'Reference Audio Player',
      goToReviewBtn: 'Open Review & Export',
      aiEnhanceBtn: 'Summarize & Proofread Thai',
      aiEnhancing: 'Proofreading & summarizing...',
      addSegmentBtn: 'Add Segment',
      emptySessionTitle: 'Start Your First Transcription',
      emptySessionDesc: 'Upload a recording or start live mic capture above. Click any timestamp to jump directly to that moment in the audio.',
      speakerPlaceholder: 'Speaker',
      textPlaceholder: 'Transcript text...',
    },
    dashboard: {
      heading: 'Conversion & Pre-Export Review Dashboard',
      subheading: 'Audit conversion stats, compare Thai proofreading, replace terms, and preview your document before exporting to Word, PDF, or Text.',
      kpis: {
        totalJobs: 'Total Transcripts',
        totalDuration: 'Total Audio Time',
        totalWords: 'Total Words',
        verifiedRatio: 'Verified Ready',
      },
      queueTitle: 'Local Conversion Queue',
      cols: {
        title: 'Title',
        source: 'Source',
        duration: 'Duration',
        words: 'Words',
        status: 'Review Status',
        exports: 'Last Export',
      },
      statusNeedsReview: 'Needs Review',
      statusVerified: 'Verified',
      sourceUpload: 'File Upload',
      sourceMic: 'Live Mic',
      sourceUrl: 'Media URL',
      markVerified: 'Mark Verified',
      markNeedsReview: 'Mark Needs Review',
      qaSectionTitle: '1. Pre-Export Quality & Thai Proofreading',
      runProofreadBtn: 'Run AI Proofread & Summary',
      runningProofread: 'Proofreading & summarizing...',
      acceptAllProofread: 'Accept All Proofread Text',
      acceptOne: 'Accept',
      rawLabel: 'Raw Transcript',
      proofreadLabel: 'AI Proofread Thai',
      findReplaceTitle: 'Find & Replace Terms',
      findPlaceholder: 'Find term...',
      replacePlaceholder: 'Replace with...',
      replaceAllBtn: 'Replace All',
      replacedToast: 'Replaced occurrences',
      speakerBatchTitle: 'Batch Rename Speakers',
      renameBtn: 'Rename',
      summaryTitle: 'AI Executive Summary',
      overviewLabel: 'Overview',
      keyPointsLabel: 'Key Points',
      actionItemsLabel: 'Action Items',
      noSummaryYet: 'No summary yet. Click "Run AI Proofread & Summary" to generate takeaways.',
      previewSectionTitle: '2. Document Preview & Export',
      exportSettings: {
        docTitle: 'Document Title',
        includeTimestamps: 'Include Timestamps',
        includeSpeakers: 'Include Speaker Names',
        includeSummary: 'Include AI Summary',
        useProofread: 'Prefer Proofread Thai Text',
      },
      exportBtns: {
        txt: 'Export .TXT',
        srt: 'Export .SRT',
        docx: 'Export Word (.DOCX)',
        pdf: 'Download .PDF',
        printPdf: 'Print / Vector PDF',
        exporting: 'Generating...',
      },
      sendToTtsBtn: 'Send Text to Speech (TTS)',
      noSessionSelected: 'No transcript selected for review',
      goToSttBtn: 'Go to Speech to Text',
    },
    tts: {
      heading: 'Text-to-Speech Studio',
      subheading: 'Secondary utility to synthesize natural single-speaker or dual-speaker dialogue WAV audio',
      modeSingle: 'Single Narrator',
      modeDialogue: 'Dual-Speaker Dialogue',
      titleLabel: 'Clip Title',
      titlePlaceholder: 'e.g. Daily Briefing or Video Voiceover',
      voiceLabel: 'Primary Voice',
      secondaryVoiceLabel: 'Second Speaker Voice',
      styleLabel: 'Delivery Style Prompt',
      stylePlaceholder: 'e.g. Warm, articulate studio presenter',
      speaker1Label: 'Speaker 1 Name',
      speaker2Label: 'Speaker 2 Name',
      scriptLabel: 'Script Text',
      scriptPlaceholder: 'Enter Thai or English text to synthesize...',
      secondaryScriptLabel: 'Speaker 2 Lines',
      secondaryScriptPlaceholder: 'Enter response lines for Speaker 2...',
      cuesHint: 'Optional vocal cues supported: <breath>, <laugh>, <gasp>, |yeah|, |mhm|',
      generateBtn: 'Generate WAV Audio',
      generating: 'Synthesizing speech...',
      savedClipsTitle: 'Saved Audio Clips',
      emptyClips: 'No generated clips yet. Enter a script above to create one.',
      downloadWav: 'Download .WAV',
    },
    api: {
      heading: 'REST API & MCP Server Integration',
      subheading: 'Connect external workflows, scripts, or AI agents to yt-dlp transcription, Thai proofreading, and TTS via REST (/api/v1/*) or Model Context Protocol (/mcp).',
      checkBtn: 'Test API & MCP Health',
      checkingBtn: 'Checking...',
      statusService: 'Service Status',
      statusGemini: 'Gemini Key',
      statusAuth: 'API Auth',
      mcpToolsDiscovered: 'Discovered MCP Tools',
      restSectionTitle: 'Available Endpoints (REST API v1 & MCP)',
      purposeCol: 'Capability',
      endpoints: {
        health: 'Inspect server, Gemini API key, yt-dlp, and ffmpeg readiness',
        transcribeUrl: 'Extract audio via yt-dlp and transcribe to Thai/EN (JSON/TXT/SRT)',
        transcribeFile: 'Multipart upload audio/video file for transcription',
        analyze: 'Proofread Thai spelling and generate executive summary',
        tts: 'Synthesize Thai or English text into WAV audio',
        mcp: 'MCP Server (JSON-RPC 2.0 Streamable HTTP) for Claude / Cursor / Agents',
      },
      curlExampleTitle: 'REST API Example (cURL)',
      mcpConfigTitle: 'MCP Client Config (Streamable HTTP)',
      mcpStdioLabel: 'Or Local Stdio Bridge (mcp-server.ts)',
      copy: 'Copy',
      copied: 'Copied',
    },
    auth: {
      signInBtn: 'Sign in with Google',
      signingIn: 'Signing in...',
      signOutBtn: 'Sign Out',
      gateTitle: 'Sign in to SiamSound Studio v2.0',
      gateSubtitle: 'Sync your Thai transcripts across every device with strict member isolation and daily quota tracking.',
      featureSync: 'Cross-device cloud sync for transcripts, edits, Thai proofreading, and summaries.',
      featureIsolation: 'Strict per-member data isolation protected by Firebase Authentication & Security Rules.',
      featureQuota: 'Real-time daily quota tracking and Admin API Tier budget governance.',
      suspendedTitle: 'Account Temporarily Suspended',
      suspendedDesc: 'Your account has been paused from creating new AI jobs by an administrator. You can still view and export existing transcripts.',
      importLocalBanner: 'Found local transcripts on this device from v1.0. Import them into your cloud account?',
      importLocalBtn: 'Import Local Work to Cloud',
      importingLocal: 'Importing...',
      importedToast: 'Imported local sessions to your cloud account',
      myQuotaLabel: 'Your Quota Today',
      requestsUnit: 'reqs',
      tokensUnit: 'tokens',
      systemStatusLabel: 'System Pool Today',
      systemHealthy: 'Healthy',
      systemNearLimit: 'Near Limit',
      systemFull: 'Daily Cap Reached',
      cloudAudioMissingNote: 'Transcript synced from cloud (source audio stays on original device)',
    },
    admin: {
      heading: 'Admin & Daily Credit Governance',
      subheading: 'Monitor system-wide token consumption, audio minutes, and per-member daily usage against your Gemini API Tier budget.',
      dateLabel: 'Report Date (Bangkok Time)',
      tierNoticeTitle: 'How Gemini API Tier Quota Tracking Works',
      tierNoticeBody: 'Gemini API does not expose a runtime endpoint for remaining Tier RPD/billing credits. This ledger tracks exact per-call usageMetadata tokens, audio minutes, and 429 events on the server against the Tier budget you set below.',
      openAiStudioLink: 'View Live Rate Limits in Google AI Studio',
      kpis: {
        systemTokens: 'System Tokens Today',
        systemMinutes: 'Audio Minutes Today',
        systemRequests: 'API Requests Today',
        activeMembers: 'Active Members / 429s',
        rateLimitHits: '429 hits',
      },
      memberUsageTitle: 'Member Directory & Daily Consumption',
      memberUsageDesc: 'See who used the system today, customize daily per-member limits (0 = system default), or pause/promote accounts.',
      cols: {
        member: 'Member',
        roleStatus: 'Role / Status',
        todayRequests: 'Today Reqs',
        todayAudio: 'Today Audio',
        todayTokens: 'Today Tokens',
        dailyCap: 'Custom Daily Cap',
        allTime: 'All-Time Total',
        actions: 'Controls',
      },
      configTitle: 'API Tier & Daily Pool Configuration',
      configDesc: 'Set the daily system credit pool matching your Gemini API Tier and default per-member allowances.',
      presetsLabel: 'Quick Tier Presets:',
      tierNameLabel: 'Current API Tier Label',
      sysTokensLabel: 'System Daily Token Budget',
      sysMinsLabel: 'System Daily Audio Minutes',
      sysReqsLabel: 'System Daily Requests',
      defTokLabel: 'Default Member Daily Tokens',
      defMinLabel: 'Default Member Daily Minutes',
      defReqLabel: 'Default Member Daily Requests',
      alertPctLabel: 'Warning Threshold (%)',
      saveConfigBtn: 'Save Tier & Quota Settings',
      savingConfig: 'Saving...',
      savedConfigToast: 'System quota settings saved.',
      logsTitle: 'Recent API Usage Audit Log',
      emptyLogs: 'No API requests recorded on this date yet.',
      suspendBtn: 'Suspend',
      activateBtn: 'Activate',
      makeAdminBtn: 'Make Admin',
      makeMemberBtn: 'Set Member',
      saveLimitsBtn: 'Save Limits',
      defaultHint: '0 = default',
      modelsSectionTitle: 'Active Gemini Model Fleet & Per-Model Usage',
      modelsSectionDesc: 'Inspect every Gemini model actively routing studio tasks and customize model selection by Plan / Tier.',
      verifyModelsBtn: 'Verify with Active API Key',
      verifyingModels: 'Checking API Key...',
      verifiedModelsSummary: 'Gemini models accessible by active key',
      pipelineCol: 'Studio Pipeline',
      activeModelCol: 'Active Primary Model',
      tierCol: 'Plan Tier',
      todayUsageCol: 'Usage Today',
      keyStatusCol: 'API Key Status',
      tierFreeBadge: 'Free / Paid',
      tierPaidBadge: 'Paid Tier',
      keyAvailable: 'Available',
      keyFallbackNote: 'Not listed (auto-fallback)',
      keyNotChecked: 'Not checked',
      pipelines: {
        sttModel: 'Audio File & URL Transcription (STT)',
        youtubeModel: 'Direct YouTube Native Fallback',
        analysisModel: 'Thai Proofreading & Summary',
        liveModel: 'Real-Time Live Microphone',
        ttsModel: 'Text-to-Speech Studio (TTS)',
      },
      modelBreakdownTitle: 'Actual Model Consumption Breakdown for Selected Date',
      noModelUsageYet: 'No model calls recorded on this date yet.',
      modelSelectorTitle: 'Select Models by Plan & Pipeline',
      modelSelectorHint: 'Pick a Plan preset above to apply recommended models + quotas together, or fine-tune any pipeline below.',
      paidModelWarning: 'One or more Paid Tier models (Pro / Gemini 4 Neon / Carbon) are selected and require a billing-enabled GEMINI_API_KEY. If unavailable on the active key, the server falls back automatically.',
      fallbackProtectionNote: 'Automatic fallback protection remains active if a primary model hits 429/503.',
    },
    common: {
      errorTitle: 'Error',
      dismiss: 'Dismiss',
      secondsUnit: 's',
      minutesUnit: 'm',
      wordsUnit: 'words',
      delete: 'Delete',
      download: 'Download',
      now: 'Just now',
    },
  },
};
