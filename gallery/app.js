// ============================================================
// 병아리반 작품 갤러리 — app.js
// 빌드 없는 정적 SPA. config.js 에 SUPABASE_URL/KEY 가 비어 있으면
// 자동으로 데모 모드(메모리 내 샘플 데이터)로 동작한다.
// ============================================================

(function () {
  "use strict";

  // ---------------------------------------------------------
  // 0. 금지어 필터 — 한국어 비속어 기본 목록 + 쉽게 추가 가능한 배열
  //    필요하면 아래 BANNED_WORDS 배열에 단어만 추가하면 된다.
  // ---------------------------------------------------------
  const BANNED_WORDS = [
    "시발", "씨발", "씨팔", "시팔", "쓰발", "ㅅㅂ", "ㅆㅂ",
    "개새끼", "개새", "새끼", "병신", "ㅄ", "지랄", "좆", "좃",
    "존나", "존나게", "졸라", "닥쳐", "미친놈", "미친년", "쳐죽",
    "죽어", "꺼져", "걸레", "창녀", "년아", "놈아", "fuck", "shit",
    "bitch", "asshole", "damn", "faggot", "니미", "느그", "애미",
    "애비", "썅", "씹", "좇", "간나", "빙신", "새꺄", "새키",
  ];

  function findBannedWord(text) {
    if (!text) return null;
    const normalized = String(text).toLowerCase().replace(/\s+/g, "");
    for (const word of BANNED_WORDS) {
      if (normalized.includes(word.toLowerCase())) return word;
    }
    return null;
  }

  // ---------------------------------------------------------
  // 1. 모드 판별 (데모 vs 실제)
  // ---------------------------------------------------------
  const cfg = window.APP_CONFIG || {};
  const hasRealConfig = !!(cfg.SUPABASE_URL && cfg.SUPABASE_KEY &&
    cfg.SUPABASE_URL.trim() && cfg.SUPABASE_KEY.trim());

  const DEMO_MODE = !hasRealConfig;

  let supabaseClient = null;
  if (!DEMO_MODE) {
    try {
      supabaseClient = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);
    } catch (e) {
      console.error("Supabase 클라이언트 생성 실패:", e);
    }
  }
  // 설정이 있으면 언제나 실제 모드다. 연결에 실패했다고 데모로 바꾸면
  // 저장되지 않은 작품에 '게시 완료'가 떠서, 올린 줄 알고 지나가게 된다.
  const useSupabase = !DEMO_MODE;

  function requireClient() {
    if (!supabaseClient) throw new Error("갤러리 서버에 연결하지 못함");
    return supabaseClient;
  }

  // ---------------------------------------------------------
  // 2. 데모 데이터 (메모리 전용, 새로고침 시 초기화)
  // ---------------------------------------------------------
  let demoIdSeq = 1000;
  function nextDemoId() { return "demo-" + (demoIdSeq++); }

  const demoApps = [
    {
      id: nextDemoId(), assignment: "1일차 MBTI 페이지", nickname: "별사탕",
      url: "https://example.com/demo-mbti-page",
      description: "내 MBTI와 어울리는 포켓몬을 소개하는 페이지를 만들었어요", likes: 6,
      feedback: [
        { nickname: "물결", content: "색깔 배합이 딱 제 MBTI 느낌이에요!" },
      ],
    },
    {
      id: nextDemoId(), assignment: "2일차 인구 대시보드", nickname: "라면왕",
      url: "https://example.com/demo-population-dashboard",
      description: "우리 동네 고령화율을 지도로 확인하는 대시보드예요", likes: 9,
      feedback: [{ nickname: "은하수", content: "지도 색상이 한눈에 들어와서 좋아요" }],
    },
    {
      id: nextDemoId(), assignment: "3일차 AI 채팅앱", nickname: "코딩요정",
      url: "https://example.com/demo-ai-chat",
      description: "여행 일정을 함께 짜주는 나만의 AI 채팅앱이에요", likes: 12,
      feedback: [
        { nickname: "산들바람", content: "질문에 대한 답변이 자연스러워요" },
        { nickname: "별똥별", content: "프롬프트 설계가 인상 깊었어요" },
      ],
    },
    {
      id: nextDemoId(), assignment: "4일차 머신러닝 프로젝트", nickname: "구름빵",
      url: "https://example.com/demo-temperature-predictor",
      description: "서울의 2050년 여름 기온을 예측해보는 앱이에요", likes: 8,
      feedback: [{ nickname: "무지개", content: "회귀선 설명이 이해하기 쉬웠어요" }],
    },
    {
      id: nextDemoId(), assignment: "5일차 최종 프로젝트", nickname: "파도소리",
      url: "https://example.com/demo-final-project",
      description: "5일 동안 배운 걸 모아 나만의 독서 기록 앱을 만들었어요", likes: 15,
      feedback: [{ nickname: "하늘색", content: "완성도가 정말 높아요, 축하해요!" }],
    },
    {
      id: nextDemoId(), assignment: "5일차 최종 프로젝트", nickname: "딸기라떼",
      url: "https://example.com/demo-final-project-2",
      description: "동네 카페 데이터를 모아 나만의 카페 추천 앱을 만들었어요", likes: 4,
      feedback: [],
    },
  ];

  // ---------------------------------------------------------
  // 3. 데이터 레이어 (데모 / 실제 공통 인터페이스)
  // ---------------------------------------------------------
  let appsCache = []; // 실제 모드에서 feedback을 합쳐 캐싱

  // 늦게 도착한 옛 응답이 새 내용을 덮지 않게 번호를 매긴다
  let loadSeq = 0;
  async function loadApps() {
    if (!useSupabase) {
      // 데모: likes 내림차순 정렬은 하지 않고 등록순 유지(참신함)
      appsCache = demoApps;
      return true;
    }
    loadSeq += 1;
    const seq = loadSeq;
    const { data: apps, error: appsErr } = await requireClient()
      .from("apps")
      .select("*")
      .order("created_at", { ascending: false });
    if (seq !== loadSeq) return false; // 기다리는 사이 더 새로운 내용이 생겼다
    if (appsErr) throw appsErr;

    const { data: fbRows, error: fbErr } = await supabaseClient
      .from("feedback")
      .select("*")
      .order("created_at", { ascending: false }); // 한 번에 받는 줄 수를 넘어도 최신 글이 남게
    if (seq !== loadSeq) return false;
    if (fbErr) throw fbErr;
    (fbRows || []).reverse(); // 화면에는 먼저 쓴 글부터

    const fbByApp = {};
    (fbRows || []).forEach((row) => {
      if (!fbByApp[row.app_id]) fbByApp[row.app_id] = [];
      fbByApp[row.app_id].push({ nickname: row.nickname, content: row.content });
    });

    appsCache = (apps || []).map((a) => ({ ...a, feedback: fbByApp[a.id] || [] }));
    return true;
  }

  // 서버 함수에 넘길 작품 항목 (최종 프로젝트가 아니면 상세 항목은 비운다)
  const WORK_FIELDS = ["assignment", "nickname", "url", "description",
    "project_topic", "data_used", "data_source_url", "project_intro"];

  function toRpcArgs(payload) {
    const args = {};
    WORK_FIELDS.forEach((k) => { args["p_" + k] = payload[k] || null; });
    return args;
  }

  async function callRpc(name, args) {
    const { data, error } = await requireClient().rpc(name, args);
    if (error) throw error;
    return data;
  }

  // 데모 모드의 비밀번호는 이 화면의 메모리에만 있다
  const demoPins = new Map();
  function demoCheck(appId, pin) {
    if (!demoApps.some((a) => a.id === appId)) return { ok: false, reason: "not_found" };
    if (!demoPins.has(appId)) return { ok: false, reason: "no_pin" };
    const s = demoPins.get(appId);
    if (s.until > Date.now()) return { ok: false, reason: "locked", minutes: Math.ceil((s.until - Date.now()) / 60000) };
    if (s.pin === pin) { s.fail = 0; return { ok: true }; }
    s.fail += 1;
    if (s.fail >= 5) { s.fail = 0; s.until = Date.now() + 600000; return { ok: false, reason: "locked", minutes: 10 }; }
    return { ok: false, reason: "wrong_pin", left: 5 - s.fail };
  }

  async function insertApp(payload, pin) {
    if (!useSupabase) {
      const newApp = { ...payload, id: nextDemoId(), likes: 0, feedback: [] };
      demoApps.unshift(newApp);
      demoPins.set(newApp.id, { pin, fail: 0, until: 0 });
      return { ok: true, app: newApp };
    }
    const res = await callRpc("submit_app", { p_pin: pin, ...toRpcArgs(payload) });
    loadSeq += 1;
    if (res.ok && !appsCache.some((a) => a.id === res.app.id)) {
      appsCache.unshift({ ...res.app, feedback: [] });
    }
    return res;
  }

  async function verifyPin(appId, pin) {
    if (!useSupabase) return demoCheck(appId, pin);
    return callRpc("verify_app_pin", { p_app_id: appId, p_pin: pin });
  }

  async function updateApp(appId, pin, payload, seenAt) {
    let res;
    if (!useSupabase) {
      res = demoCheck(appId, pin);
      if (!res.ok) return res;
      res = { ok: true, app: payload };
    } else {
      res = await callRpc("update_app", { p_app_id: appId, p_pin: pin, p_seen_at: seenAt || null, ...toRpcArgs(payload) });
      if (!res.ok) return res;
    }
    loadSeq += 1;
    const app = appsCache.find((a) => a.id === appId);
    if (app) {
      WORK_FIELDS.forEach((k) => { app[k] = res.app[k] || null; });
      if (res.app.updated_at) app.updated_at = res.app.updated_at;
    }
    return res;
  }

  async function deleteApp(appId, pin) {
    let res;
    if (!useSupabase) {
      res = demoCheck(appId, pin);
      if (res.ok) demoPins.delete(appId);
    } else {
      res = await callRpc("delete_app", { p_app_id: appId, p_pin: pin });
    }
    loadSeq += 1;
    if (res.ok || res.reason === "not_found") {
      const i = appsCache.findIndex((a) => a.id === appId);
      if (i >= 0) appsCache.splice(i, 1);
    }
    return res;
  }

  // 비밀번호 확인 결과를 사람이 읽는 말로
  function pinMessage(res) {
    switch (res && res.reason) {
      case "bad_pin": return "비밀번호는 숫자 4자리로 정해주세요.";
      case "wrong_pin": return `비밀번호가 달라요. ${res.left}번 더 틀리면 10분 동안 잠겨요.`;
      case "locked": return `여러 번 틀려서 잠겼어요. ${res.minutes}분쯤 뒤에 다시 시도하거나 강사에게 말씀해주세요.`;
      case "no_pin": return "비밀번호 없이 올라온 작품이라 여기서는 고칠 수 없어요. 강사에게 말씀해주세요.";
      case "changed": return "다른 창에서 먼저 고친 내용이 있어요. 이 창을 닫고 다시 열어 고쳐주세요.";
      case "not_found": return "이미 지워진 작품이에요.";
      default: return "처리하지 못했어요. 잠시 후 다시 시도해주세요.";
    }
  }

  async function likeApp(appId) {
    if (!useSupabase) {
      const app = demoApps.find((a) => a.id === appId);
      if (!app) throw new Error("app not found");
      app.likes += 1;
      return app.likes;
    }
    const { data, error } = await requireClient().rpc("increment_likes", { p_app_id: appId });
    if (error) throw error;
    loadSeq += 1;
    const app = appsCache.find((a) => a.id === appId);
    if (app) app.likes = data;
    return data;
  }

  async function insertFeedback(appId, nickname, content) {
    if (!useSupabase) {
      const app = demoApps.find((a) => a.id === appId);
      if (!app) throw new Error("app not found");
      app.feedback.push({ nickname, content });
      return;
    }
    const { error } = await requireClient()
      .from("feedback")
      .insert([{ app_id: appId, nickname, content }]);
    if (error) throw error;
    loadSeq += 1;
    const app = appsCache.find((a) => a.id === appId);
    if (app) app.feedback.push({ nickname, content });
  }

  // ---------------------------------------------------------
  // 4. 좋아요 중복 방지 (같은 브라우저에서 같은 카드 재클릭 방지)
  // ---------------------------------------------------------
  const LIKED_KEY = "snui_gallery_liked_ids";
  function getLikedSet() {
    try {
      return new Set(JSON.parse(localStorage.getItem(LIKED_KEY) || "[]"));
    } catch (e) {
      return new Set();
    }
  }
  function saveLiked(id) {
    const s = getLikedSet();
    s.add(id);
    try { localStorage.setItem(LIKED_KEY, JSON.stringify([...s])); } catch (e) { /* noop */ }
  }

  // ---------------------------------------------------------
  // 5. 상태 & 필터
  // ---------------------------------------------------------
  let filterAssignment = "all";

  // ---------------------------------------------------------
  // 6. DOM 유틸
  // ---------------------------------------------------------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $all = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function isHttpsUrl(str) {
    try {
      const u = new URL(str);
      return u.protocol === "https:" && str.startsWith("https://"); // DB의 규칙과 같게
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------
  // 7. 렌더링
  // ---------------------------------------------------------
  const gridEl = $("#galleryGrid");
  const emptyEl = $("#galleryEmpty");
  const countEl = $("#galleryCount");
  const cardTemplate = $("#cardTemplate");
  const likedSet = getLikedSet();

  const drafts = new Map();       // 작품별로 쓰던 피드백
  const sendingIds = new Set();   // 피드백을 보내는 중인 작품
  const cardOf = (id) => gridEl.querySelector(`.card[data-app-id="${id}"]`);

  function renderGallery() {
    const filtered = appsCache.filter((a) => {
      if (filterAssignment !== "all" && a.assignment !== filterAssignment) return false;
      return true;
    });

    // 카드를 새로 그리거나 다른 일차를 보고 와도 쓰던 피드백은 남긴다
    $all(".card", gridEl).forEach((c) => {
      drafts.set(c.dataset.appId, {
        open: $("details.feedback-block", c).open,
        nickname: $(".fb-nickname", c).value,
        content: $(".fb-content", c).value,
      });
    });

    gridEl.innerHTML = "";
    countEl.textContent = `총 ${filtered.length}개 작품`;
    emptyEl.hidden = filtered.length > 0;

    filtered.forEach((app) => {
      const node = cardTemplate.content.cloneNode(true);

      node.querySelector(".card").dataset.appId = app.id;
      node.querySelector(".assignment-badge").textContent = app.assignment;
      node.querySelector(".card-nickname").textContent = app.nickname;
      node.querySelector(".card-desc").textContent = app.description;

      // 최종 프로젝트 상세 항목 (값이 있는 게시물에만 표시)
      const infoEl = buildProjectInfo(app);
      if (infoEl) node.querySelector(".card-desc").after(infoEl);

      const goBtn = node.querySelector(".btn-go");
      goBtn.href = app.url;

      const likeBtn = node.querySelector(".btn-like");
      const likeCountEl = node.querySelector(".like-count");
      likeCountEl.textContent = app.likes;
      if (likedSet.has(app.id)) {
        likeBtn.classList.add("liked");
        likeBtn.disabled = true;
      }
      likeBtn.addEventListener("click", async () => {
        if (likedSet.has(app.id)) return;
        likeBtn.disabled = true;
        try {
          const newCount = await likeApp(app.id);
          likeCountEl.textContent = newCount;
          likeBtn.classList.add("liked");
          likedSet.add(app.id);
          saveLiked(app.id);
        } catch (e) {
          console.error(e);
          likeBtn.disabled = false;
          alert("좋아요 처리 중 오류가 발생했어요. 잠시 후 다시 시도해주세요.");
        }
      });

      node.querySelector(".btn-manage").addEventListener("click", () => openManage(app.id));

      const fbCountEl = node.querySelector(".fb-count");
      const fbListEl = node.querySelector(".fb-list");
      fbCountEl.textContent = `(${app.feedback.length})`;
      renderFeedbackList(fbListEl, app.feedback);

      const fbForm = node.querySelector(".fb-form");
      const draft = drafts.get(String(app.id));
      if (draft) {
        node.querySelector("details.feedback-block").open = draft.open;
        fbForm.querySelector(".fb-nickname").value = draft.nickname;
        fbForm.querySelector(".fb-content").value = draft.content;
      }
      const fbMsg = node.querySelector(".fb-msg");
      fbForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const nickInput = fbForm.querySelector(".fb-nickname");
        const contentInput = fbForm.querySelector(".fb-content");
        const nickname = nickInput.value.trim();
        const content = contentInput.value.trim();

        fbMsg.hidden = true;
        fbMsg.className = "fb-msg";

        if (!nickname || !content) {
          showFbMsg(fbMsg, "닉네임과 피드백을 모두 입력해주세요.", "error");
          return;
        }
        const banned = findBannedWord(nickname) || findBannedWord(content);
        if (banned) {
          showFbMsg(fbMsg, "부적절한 표현이 포함되어 있어 등록할 수 없어요.", "error");
          return;
        }

        if (sendingIds.has(app.id)) return; // 답을 기다리는 중 (두 번 보냄 방지)
        const submitBtn = fbForm.querySelector("button[type=submit]");
        submitBtn.disabled = true;
        sendingIds.add(app.id);
        try {
          await insertFeedback(app.id, nickname, content);
          nickInput.value = "";
          contentInput.value = "";
          // 기다리는 사이 카드가 새로 그려졌으면 그 칸도 비운다
          drafts.delete(String(app.id));
          const nowCard = cardOf(app.id);
          if (nowCard && $(".fb-content", nowCard).value.trim() === content) {
            $(".fb-nickname", nowCard).value = "";
            $(".fb-content", nowCard).value = "";
          }
          // 댓글 등록 후 서버에서 최신 데이터를 받아 전체를 새로고침한다.
          // (다른 사람이 남긴 댓글·좋아요도 이때 함께 반영된다)
          try {
            await loadApps();
            renderGallery();
            const card = cardOf(app.id);
            if (card) {
              const det = card.querySelector("details.feedback-block");
              if (det) det.open = true;
              const msg = card.querySelector(".fb-msg");
              if (msg) showFbMsg(msg, "피드백을 남겼어요. 고마워요!", "ok");
            }
          } catch (reloadErr) {
            // 새로고침에 실패해도 방금 단 댓글은 로컬 캐시에 있으니 그 자리에서만 갱신
            fbCountEl.textContent = `(${app.feedback.length})`;
            renderFeedbackList(fbListEl, app.feedback);
            showFbMsg(fbMsg, "피드백을 남겼어요. 고마워요!", "ok");
          }
        } catch (err) {
          console.error(err);
          const nowCard = cardOf(app.id);
          showFbMsg(nowCard ? $(".fb-msg", nowCard) : fbMsg, "등록 중 오류가 발생했어요. 잠시 후 다시 시도해주세요.", "error");
        } finally {
          sendingIds.delete(app.id);
          submitBtn.disabled = false;
        }
      });

      gridEl.appendChild(node);
    });
  }

  // 최종 프로젝트 상세 블록 — 값이 하나도 없으면 null 반환
  function buildProjectInfo(app) {
    if (app.assignment !== FINAL_ASSIGNMENT) return null;
    const rows = [
      ["📌 주제", app.project_topic],
      ["📊 데이터", app.data_used],
    ];
    const hasAny = app.project_topic || app.data_used || app.data_source_url || app.project_intro;
    if (!hasAny) return null;

    const wrap = document.createElement("div");
    wrap.className = "project-info";

    rows.forEach(([label, value]) => {
      if (!value) return;
      const div = document.createElement("div");
      const labelSpan = document.createElement("span");
      labelSpan.className = "pi-label";
      labelSpan.textContent = label;
      div.appendChild(labelSpan);
      div.appendChild(document.createTextNode(value));
      wrap.appendChild(div);
    });

    // 출처 링크는 https 로 시작할 때만 링크로 렌더링 (그 외에는 일반 텍스트)
    if (app.data_source_url) {
      const div = document.createElement("div");
      const labelSpan = document.createElement("span");
      labelSpan.className = "pi-label";
      labelSpan.textContent = "🔗 출처";
      div.appendChild(labelSpan);
      if (/^https:\/\//.test(app.data_source_url)) {
        const a = document.createElement("a");
        a.href = app.data_source_url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = app.data_source_url;
        div.appendChild(a);
      } else {
        div.appendChild(document.createTextNode(app.data_source_url));
      }
      wrap.appendChild(div);
    }

    if (app.project_intro) {
      const p = document.createElement("p");
      p.className = "pi-intro";
      p.textContent = app.project_intro;
      wrap.appendChild(p);
    }
    return wrap;
  }

  function showFbMsg(el, text, type) {
    el.textContent = text;
    el.hidden = false;
    el.className = "fb-msg " + type;
  }

  function renderFeedbackList(listEl, feedback) {
    listEl.innerHTML = "";
    if (!feedback.length) {
      const li = document.createElement("li");
      li.className = "fb-empty";
      li.textContent = "아직 피드백이 없어요. 첫 피드백을 남겨보세요!";
      listEl.appendChild(li);
      return;
    }
    feedback.forEach((f) => {
      const li = document.createElement("li");
      const nickSpan = document.createElement("span");
      nickSpan.className = "fb-nick";
      nickSpan.textContent = f.nickname;
      li.appendChild(nickSpan);
      li.appendChild(document.createTextNode(f.content));
      listEl.appendChild(li);
    });
  }

  // ---------------------------------------------------------
  // 8. 탭 & 필터 이벤트
  // ---------------------------------------------------------
  function initTabs() {
    $all(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        $all(".tab").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const view = btn.dataset.view;
        $all(".view").forEach((v) => v.classList.remove("active"));
        $("#view-" + view).classList.add("active");
      });
    });
  }

  // 방금 올리거나 고친 작품이 걸러져 안 보이면 그 일차로 바꿔 준다
  function revealAssignment(assignment) {
    if (filterAssignment === "all" || filterAssignment === assignment) return;
    filterAssignment = assignment;
    $all("#assignmentFilter .chip-btn").forEach((b) => b.classList.toggle("active", b.dataset.assignment === assignment));
  }

  function initFilters() {
    $all("#assignmentFilter .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        $all("#assignmentFilter .chip-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        filterAssignment = btn.dataset.assignment;
        renderGallery();
      });
    });
  }

  // ---------------------------------------------------------
  // 9. 제출 폼
  // ---------------------------------------------------------
  const FINAL_ASSIGNMENT = "5일차 최종 프로젝트";

  // 제출 화면(f-)과 수정 창(e-)이 같은 규칙을 쓴다. 문제가 있으면 { error }를 돌려준다.
  function readWork(prefix) {
    const v = (name) => $("#" + prefix + name).value.trim();
    const assignment = v("assignment");
    const nickname = v("nickname");
    const url = v("url");
    const description = v("desc");

    if (!assignment || !nickname || !url || !description) {
      return { error: "모든 필수 항목(*)을 입력해주세요." };
    }
    if (!isHttpsUrl(url)) {
      return { error: "앱 URL은 https:// 로 시작하는 올바른 주소여야 해요." };
    }
    if (nickname.length > 20 || description.length > 80 || url.length > 300) {
      return { error: "입력 길이가 너무 길어요. 조금 줄여주세요." };
    }
    if (findBannedWord(nickname) || findBannedWord(description)) {
      return { error: "닉네임·소개 중 부적절한 표현이 포함되어 있어요. 확인 후 다시 제출해주세요." };
    }
    const payload = { assignment, nickname, url, description };
    if (assignment !== FINAL_ASSIGNMENT) return { payload };

    // 최종 프로젝트 상세 항목 검증
    const topic = v("topic");
    const dataUsed = v("data");
    const dataSrc = v("datasrc");
    const intro = v("intro");
    if (!topic || !dataUsed || !intro) {
      return { error: "최종 프로젝트는 주제·사용한 데이터·소개를 모두 입력해주세요." };
    }
    if (dataSrc && !isHttpsUrl(dataSrc)) {
      return { error: "데이터 출처 링크는 https:// 로 시작하는 올바른 주소여야 해요." };
    }
    if (topic.length > 60 || dataUsed.length > 120 || dataSrc.length > 300 || intro.length > 300) {
      return { error: "입력 길이가 너무 길어요. 조금 줄여주세요." };
    }
    if (findBannedWord(topic) || findBannedWord(dataUsed) || findBannedWord(intro)) {
      return { error: "입력 내용 중 부적절한 표현이 포함되어 있어요. 확인 후 다시 제출해주세요." };
    }
    payload.project_topic = topic;
    payload.data_used = dataUsed;
    payload.data_source_url = dataSrc || null; // 직접 모은 자료면 비워 둔다
    payload.project_intro = intro;
    return { payload };
  }

  function showFormMsg(el, text, type) {
    el.textContent = text;
    el.hidden = false;
    el.className = "form-msg " + type;
  }

  const isPin = (s) => /^[0-9]{4}$/.test(s);

  function initSubmitForm() {
    const form = $("#submitForm");
    const msgEl = $("#formMsg");
    const finalFieldsEl = $("#finalFields");

    // 5일차 최종 프로젝트를 고르면 상세 항목 입력칸을 펼친다
    $("#f-assignment").addEventListener("change", () => {
      finalFieldsEl.hidden = $("#f-assignment").value !== FINAL_ASSIGNMENT;
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      msgEl.hidden = true;
      const { payload, error } = readWork("f-");
      if (error) return showFormMsg(msgEl, error, "error");
      const pin = $("#f-pin").value;
      if (!isPin(pin)) return showFormMsg(msgEl, pinMessage({ reason: "bad_pin" }), "error");

      const submitBtn = form.querySelector(".btn-primary");
      submitBtn.disabled = true;
      try {
        const res = await insertApp(payload, pin);
        if (!res.ok) return showFormMsg(msgEl, pinMessage(res), "error");
        form.reset();
        finalFieldsEl.hidden = true;
        showFormMsg(msgEl, useSupabase
          ? "게시 완료! 갤러리 탭에서 확인해보세요. 고치거나 지울 때는 방금 정한 숫자 4자리가 필요해요."
          : "연습 모드로 올렸어요. 지금은 이 화면에서만 보이고, 새로고침하면 사라져요.", "ok");
        revealAssignment(payload.assignment);
        renderGallery();
      } catch (err) {
        console.error(err);
        showFormMsg(msgEl, "게시하지 못했어요. 적은 내용은 그대로 있으니 잠시 후 다시 눌러주세요.", "error");
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  // ---------------------------------------------------------
  // 9-2. 내 작품 수정 · 삭제 (숫자 4자리 비밀번호)
  // ---------------------------------------------------------
  let manageId = null;   // 지금 창에서 다루는 작품
  let managePin = "";    // 확인을 통과한 비밀번호 (창을 닫으면 지운다)
  let editBase = null;   // 수정 창을 열 때의 작품 내용

  function openManage(appId) {
    const app = appsCache.find((a) => a.id === appId);
    if (!app) return;
    manageId = appId;
    managePin = "";
    $("#m-target").textContent = `${app.nickname} · ${app.assignment}`;
    $("#pinForm").reset();
    $("#pinForm").hidden = false;
    $("#editForm").hidden = true;
    $("#deleteConfirm").hidden = true;
    $("#pinMsg").hidden = true;
    $("#editMsg").hidden = true;
    $("#manageDialog").showModal();
    $("#m-pin").focus();
  }

  function fillEditForm(app) {
    $("#e-assignment").value = app.assignment;
    $("#e-nickname").value = app.nickname;
    $("#e-url").value = app.url;
    $("#e-desc").value = app.description;
    $("#e-topic").value = app.project_topic || "";
    $("#e-data").value = app.data_used || "";
    $("#e-datasrc").value = app.data_source_url || "";
    $("#e-intro").value = app.project_intro || "";
    $("#e-finalFields").hidden = app.assignment !== FINAL_ASSIGNMENT;
    $("#e-keptHint").hidden = app.assignment === FINAL_ASSIGNMENT || !app.project_topic;
  }

  function initManage() {
    const dialog = $("#manageDialog");
    const pinForm = $("#pinForm");
    const editForm = $("#editForm");
    const pinMsg = $("#pinMsg");
    const editMsg = $("#editMsg");
    const confirmEl = $("#deleteConfirm");
    const buttons = () => $all("button", dialog);

    // 누른 뒤 답이 올 때까지 단추를 잠근다 (두 번 눌림 방지)
    async function locked(msgEl, work) {
      buttons().forEach((b) => { b.disabled = true; });
      msgEl.hidden = true;
      try {
        await work();
      } catch (err) {
        console.error(err);
        showFormMsg(msgEl, "처리하지 못했어요. 잠시 후 다시 시도해주세요.", "error");
      } finally {
        buttons().forEach((b) => { b.disabled = false; });
      }
    }

    $all("[data-close]", dialog).forEach((b) => b.addEventListener("click", () => dialog.close()));
    dialog.addEventListener("close", () => {
      manageId = null;
      managePin = "";
      editBase = null;
      pinForm.reset();
      editForm.reset();
    });

    $("#e-assignment").addEventListener("change", () => {
      const isFinal = $("#e-assignment").value === FINAL_ASSIGNMENT;
      $("#e-finalFields").hidden = isFinal === false;
      $("#e-keptHint").hidden = isFinal || !(editBase && editBase.project_topic);
    });

    pinForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = manageId;
      const pin = $("#m-pin").value;
      if (!isPin(pin)) return showFormMsg(pinMsg, "숫자 4자리를 입력해주세요.", "error");
      return locked(pinMsg, async () => {
        const res = await verifyPin(id, pin);
        if (manageId !== id) return; // 기다리는 사이 창을 닫았다
        if (!res.ok) {
          $("#m-pin").value = "";
          return showFormMsg(pinMsg, pinMessage(res), "error");
        }
        // 가장 최근 내용을 고치게 한다 (받는 사이 다른 일이 끼어들었으면 다시 받는다)
        for (let i = 0; i < 3 && !(await loadApps()); i += 1);
        if (manageId !== id) return;
        const app = appsCache.find((a) => a.id === id);
        if (!app) return showFormMsg(pinMsg, pinMessage({ reason: "not_found" }), "error");
        managePin = pin;
        editBase = { ...app };
        fillEditForm(app);
        pinForm.hidden = true;
        editForm.hidden = false;
      });
    });

    editForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = manageId;
      const { payload, error } = readWork("e-");
      if (error) return showFormMsg(editMsg, error, "error");
      if (payload.assignment !== FINAL_ASSIGNMENT) {
        // 일차를 잘못 바꿔도 상세 항목은 보관한다 (화면에는 5일차일 때만 보인다)
        // 단, 칸을 비웠으면 지우려는 뜻이므로 지운다
        [["topic", "project_topic"], ["data", "data_used"], ["datasrc", "data_source_url"], ["intro", "project_intro"]]
          .forEach(([el, k]) => { payload[k] = $("#e-" + el).value.trim() ? editBase[k] : null; });
      }
      return locked(editMsg, async () => {
        const res = await updateApp(id, managePin, payload, editBase.updated_at);
        if (res.ok) {
          revealAssignment(payload.assignment);
          renderGallery();
          if (manageId === id) dialog.close();
          return toast("고쳤어요.");
        }
        if (manageId === id) showFormMsg(editMsg, pinMessage(res), "error");
      });
    });

    $("#btnDelete").addEventListener("click", () => { confirmEl.hidden = false; $("#btnDeleteNo").focus(); });
    $("#btnDeleteNo").addEventListener("click", () => { confirmEl.hidden = true; });
    $("#btnDeleteYes").addEventListener("click", () => {
      const id = manageId;
      return locked(editMsg, async () => {
        const res = await deleteApp(id, managePin);
        if (res.ok || res.reason === "not_found") {
          renderGallery();
          if (manageId === id) dialog.close();
          return toast("작품을 지웠어요.");
        }
        if (manageId === id) showFormMsg(editMsg, pinMessage(res), "error");
      });
    });
  }

  let toastTimer = null;
  function toast(text) {
    const el = $("#toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3000);
  }

  // ---------------------------------------------------------
  // 10. 모드 배지
  // ---------------------------------------------------------
  function renderModeBadge() {
    // 모드 배지는 화면에 표시하지 않는다 (요청에 따라 제거)
  }

  // ---------------------------------------------------------
  // 11. 시작
  // ---------------------------------------------------------
  // 5초마다 새 작품을 받아온다. 다만 화면을 다시 그리면 사용자가 하던 일이 끊기므로
  // (입력 중 · 피드백 펼침 · 제출 탭) 지금 건드리면 안 되는 상황이면 이번 회차는 건너뛴다.
  const REFRESH_MS = 5000;

  function busyNow() {
    if (document.visibilityState !== "visible") return true;      // 다른 탭 보는 중
    if (document.querySelector(".tab.active")?.dataset.view !== "gallery") return true;
    const el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true; // 입력 중
    if (gridEl.querySelector("details[open]")) return true;        // 피드백 펼쳐 둠
    if (document.querySelector("dialog[open]")) return true;       // 작품을 고치는 중
    return false;
  }

  // 내용이 그대로면 다시 그리지 않는다 (깜빡임 방지)
  function snapshot() {
    return appsCache.map((a) => [a.id, a.updated_at || "", a.likes, a.feedback ? a.feedback.length : 0].join(":")).join("|");
  }

  function startAutoRefresh(firstLoadOk) {
    if (!useSupabase) return; // 데모 모드는 받아올 곳이 없다
    let last = firstLoadOk ? snapshot() : null;
    let loading = false;
    setInterval(async () => {
      if (loading || busyNow()) return; // 느린 연결에서는 앞의 답을 먼저 기다린다
      loading = true;
      try {
        if (!(await loadApps())) return;
      } catch (e) {
        return; // 잠깐 끊긴 것일 수 있으니 조용히 넘기고 다음 회차에 다시 시도
      } finally {
        loading = false;
      }
      if (busyNow()) return; // 받아오는 사이에 입력을 시작했을 수 있다
      const now = snapshot();
      if (now === last) return;
      last = now;
      renderGallery();
    }, REFRESH_MS);
  }

  async function init() {
    initTabs();
    initFilters();
    initSubmitForm();
    initManage();
    renderModeBadge();
    countEl.textContent = "작품을 불러오는 중이에요…";
    try {
      await loadApps();
    } catch (e) {
      console.error("데이터 로딩 실패:", e);
      countEl.textContent = "작품을 불러오지 못했어요. 새로고침해 보고, 계속 안 되면 강사에게 알려주세요.";
      startAutoRefresh(false); // 연결이 돌아오면 저절로 채워진다
      return;             // '아직 올라온 작품이 없어요'로 잘못 보이지 않게 여기서 멈춘다
    }
    renderGallery();
    startAutoRefresh(true);
  }

  document.addEventListener("DOMContentLoaded", init);
})();

// ── 사용성 보강 (2026-07-18 점검 반영) ──
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-go-submit]");
  if (!btn) return;
  const tab = [...document.querySelectorAll(".tab")].find(b => (b.dataset.view || "") === "submit");
  if (tab) { tab.click(); window.scrollTo({ top: 0, behavior: "smooth" }); }
});
// 닉네임/팀명이 최대 길이에 닿으면 조용히 잘리지 않게 안내
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.maxLength || el.maxLength < 0 || el.tagName !== "INPUT") return;
  if (el.classList.contains("pin")) return; // 비밀번호는 4자리를 다 채우는 것이 맞다
  if (el.value.length >= el.maxLength) {
    let hint = el.parentElement.querySelector(".len-hint");
    if (!hint) {
      hint = document.createElement("span");
      hint.className = "len-hint";
      el.parentElement.appendChild(hint);
    }
    hint.textContent = `최대 ${el.maxLength}자까지 쓸 수 있어요.`;
  } else {
    const hint = el.parentElement.querySelector(".len-hint");
    if (hint) hint.remove();
  }
});
