/* Smart Gujarati & English PDF/Text -> Multi-Topic Mock Test Parser (v2)
 * Handles ALL common Gujarat exam formats (TET/TAT/GPSC/BAOU/GCERT):
 * - Topics: Topic:, ટોપિક:, વિષય:, પ્રકરણ 1:, પ્રકરણ ૧:, એકમ ૧:, યુનિટ 1:, Chapter 1:, Unit 1:, ભાગ A:, === ... ===, # ...
 * - Questions: 1., 1), (1), [1], ૧., ૧), Q1., Q.1, પ્ર.1, પ્રશ્ન 1:, પ્રશ્ન ૧, પ્રશ્ન ક્રમ ૧: (same-line OR next-line!)
 * - Options: (A)(B)(C)(D), A)B)C)D), A.B.C.D., [A]..[D], (ક)(ખ)(ગ)(ઘ), (અ)(બ)(ક)(ડ), (अ)(ब)(क)(ड), inline OR multiline!
 * - Answers: ઉત્તર:, સાચો ઉત્તર:, પૂર્ણ ઉત્તર:, જવાબ:, સાચો જવાબ:, Ans:, Answer:, Correct:, Key:, *, ✓, ✔, trailing Answer Key!
 * - Explanations: સમજૂતી:, સચોટ સમજૂતી:, વિગતવાર સમજૂતી:, સ્પષ્ટીકરણ:, Explanation:, Solution:, Note:
 * + Anti-Repeat Answer-Preserving Option Rotation Engine
 */
(function (global) {
  "use strict";

  const GUJARATI_DIGITS = {
    "૦": "0", "૧": "1", "૨": "2", "૩": "3", "૪": "4",
    "૫": "5", "૬": "6", "૭": "7", "૮": "8", "૯": "9",
    "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
    "५": "5", "६": "6", "७": "7", "८": "8", "९": "9"
  };

  function toAsciiDigits(str) {
    return String(str || "").replace(/[૦-૯०-९]/g, (ch) => GUJARATI_DIGITS[ch] || ch);
  }

  function genId(prefix) {
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function normalizeToken(token) {
    return toAsciiDigits(String(token || "").trim())
      .replace(/[().:\[\]*✓✔\-–—\s]/g, "")
      .toUpperCase();
  }

  // Scheme-aware mapping:
  // If a question uses અ/બ/ક/ડ (or Devanagari अ/ब/क/ड), then ક is index 2!
  // Otherwise ક/ખ/ગ/ઘ maps ક -> 0, ખ -> 1, ગ -> 2, ઘ -> 3.
  function mapLetterToIndex(token, scheme) {
    const t = normalizeToken(token);
    if (!t) return -1;
    if (t === "A" || t === "1") return 0;
    if (t === "B" || t === "2") return 1;
    if (t === "C" || t === "3") return 2;
    if (t === "D" || t === "4") return 3;

    if (scheme === "abkd" || t === "અ" || t === "બ" || t === "ડ" || t === "अ" || t === "ब" || t === "ड") {
      if (t === "અ" || t === "अ") return 0;
      if (t === "બ" || t === "ब") return 1;
      if (t === "ક" || t === "क") return 2;
      if (t === "ડ" || t === "ड") return 3;
    }

    if (t === "ક" || t === "क") return 0;
    if (t === "ખ" || t === "ख") return 1;
    if (t === "ગ" || t === "ग") return 2;
    if (t === "ઘ" || t === "घ") return 3;
    return -1;
  }

  function hasCorrectMarker(str) {
    return /(\*|✓|✔|★|\[correct\]|\(સાચો\)|\(correct\)|\(ans\)|\[સાચો\])\s*$/i.test(String(str || "").trim());
  }

  function stripCorrectMarker(str) {
    return String(str || "")
      .trim()
      .replace(/(\*|✓|✔|★|\[correct\]|\(સાચો\)|\(correct\)|\(ans\)|\[સાચો\])\s*$/i, "")
      .trim();
  }

  const OPT_CHAR_GROUP = "A-Da-dકખગઘઅબડअ-कखगघबड";

  function splitInlineOptions(line) {
    // Matches "(A) ...", "A) ...", "A. ...", "(અ) ...", "ક) ...", separated by spaces/tabs/pipes
    const regex = new RegExp(
      "(?:^|[\\s|•]+)([\\[(]?(?:A|B|C|D|a|b|c|d|અ|બ|ક|ખ|ગ|ઘ|ડ|अ|ब|क|ख|ग|घ|ड)[\\]).:\\-–—])\\s*(?=\\S)",
      "g"
    );
    const matches = [];
    let m;
    while ((m = regex.exec(line)) !== null) {
      const full = m[0];
      const marker = m[1];
      // Must actually have a delimiter like ( ) [ ] . : - after the letter so plain words like "આ " don't match
      if (!/[().:\[\]\-–—]/.test(marker)) continue;
      // Avoid matching "(A)" if it's purely at start of a long section title with only 1 match
      const leadLen = full.indexOf(marker);
      const markerStart = m.index + leadLen;
      const contentStart = markerStart + marker.length;
      matches.push({
        markerStart,
        contentStart,
        rawLetter: marker
      });
    }
    if (matches.length < 2) return null;

    // Detect option scheme (abkd vs kkhg) from all markers on this line
    const hasAbkd = matches.some((x) => /[અબડअबड]/.test(x.rawLetter));
    const scheme = hasAbkd ? "abkd" : "kkhg";
    const result = [];

    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].contentStart;
      const stop = i + 1 < matches.length ? matches[i + 1].markerStart : line.length;
      const optIdx = mapLetterToIndex(matches[i].rawLetter, scheme);
      const rawText = line.slice(start, stop).replace(/^[\s|]+|[\s|]+$/g, "").trim();
      if (optIdx >= 0 && rawText) {
        result.push({ optIdx, text: rawText, rawLetter: matches[i].rawLetter, scheme });
      }
    }
    // Require at least 2 distinct option indexes
    const uniqueIdx = new Set(result.map((r) => r.optIdx));
    return uniqueIdx.size >= 2 ? result : null;
  }

  // Parse trailing Answer Key block like "Answer Key: 1-B, 2-A" or "જવાબવહી:\n1. (બ)\n2. (ક)"
  function extractAnswerKeySection(rawText) {
    const keyMap = {};
    const markerRegex = /(?:^|\n)\s*(?:answer\s*key|ans\s*key|જવાબવહી|જવાબ\s*કી|ઉત્તરવહી|ઉત્તર\s*કી|સાચા\s*ઉત્તરો)\s*[:\-–—]?\s*([\s\S]*)$/i;
    const match = markerRegex.exec(rawText);
    if (!match) return { bodyText: rawText, keyMap };

    const keyBlock = match[1];
    const bodyText = rawText.slice(0, match.index).trim();
    const usesAbkd = /[અબડअबड]/.test(keyBlock);
    const scheme = usesAbkd ? "abkd" : "kkhg";
    const pairRegex = /([0-9૦-૯०-९]+)\s*[.\-–—:)=]\s*[\[(]?(A|B|C|D|a|b|c|d|અ|બ|ક|ખ|ગ|ઘ|ડ|1|2|3|4)[\])]?/g;
    let pm;
    while ((pm = pairRegex.exec(keyBlock)) !== null) {
      const qNum = parseInt(toAsciiDigits(pm[1]), 10);
      const optIdx = mapLetterToIndex(pm[2], scheme);
      if (!isNaN(qNum) && optIdx >= 0) {
        keyMap[qNum] = optIdx;
      }
    }
    return { bodyText, keyMap };
  }

  function parseAnswerToken(val, scheme) {
    const trimmed = String(val || "").trim();
    if (!trimmed) return { idx: -1, text: "" };

    // e.g. "(B)", "(B) બાળ વિકાસ", "B.", "B) ...", "ખ", "(બ) સમજ", "C - સાપેક્ષ"
    const m = /^[\[(✓✔★\s]*(A|B|C|D|a|b|c|d|અ|બ|ક|ખ|ગ|ઘ|ડ|अ|ब|क|ख|ग|घ|ड|1|2|3|4)\s*[\]).:\-–—\s]*(.*)$/.exec(trimmed);
    if (m) {
      const letter = m[1];
      const rest = (m[2] || "").trim();
      const idx = mapLetterToIndex(letter, scheme);
      // Confirm it's really an option letter marker (not the start of a normal word like "A man..." or Gujarati word starting with ક/બ/અ!)
      const hasMarker = /^[\[(✓✔★]/.test(trimmed) ||
        /^[\[(✓✔★\s]*[A-Da-dઅબકખગઘડअबकखगघड1-4]\s*[\]).:\-–—]/.test(trimmed) ||
        rest.length === 0;
      if (idx >= 0 && hasMarker) {
        return { idx, text: rest };
      }
    }
    return { idx: -1, text: trimmed };
  }

  /**
   * Main parser: takes raw PDF/text and splits into topic groups:
   * Returns: Array<{ topicName: string, questions: Array<Question> }>
   */
  function parseTextToTopicGroups(rawInput, fallbackTopicName) {
    const cleanFallback = (fallbackTopicName || "સામાન્ય મોક ટેસ્ટ").trim();
    let normalized = String(rawInput || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\u00A0/g, " ")
      .replace(/\u200B|\u200C|\u200D/g, "")
      .trim();

    if (!normalized) return [];

    // Pre-split inline question boundaries like: "... (D) carrot 12 . Next Q (A) ... 13 . Next Q"
    // Also supports space before dot ("11 .") and Gujarati digits ("૧૧ .")!
    normalized = normalized.replace(
      /([^\n(])\s+([0-9૦-૯०-९]{1,3})\s*([.)])\s+(?=\S)/g,
      (full, prevCh, numStr, punct, offset, whole) => {
        if (prevCh === "(") return full;
        const before = whole.slice(Math.max(0, offset - 70), offset + 1);
        const isAfterOptionD = /\([Ddડઘ]\)|\b[Ddડઘ][.)]/.test(before);
        const isAfterSentenceEnd = /[.?!)\]]$/.test(prevCh) && !/\(\s*$/.test(before);
        const isAfterClosingFont = /⟦\/pf_\d+⟧$/.test(before);
        if (isAfterOptionD || isAfterSentenceEnd || isAfterClosingFont) {
          return `${prevCh}\n${numStr}${punct} `;
        }
        return full;
      }
    );

    const { bodyText, keyMap } = extractAnswerKeySection(normalized);
    const lines = bodyText.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

    const groups = [];
    let currentTopic = cleanFallback;
    let currentQ = null;
    let lastOptionIdx = -1;
    let awaitingQuestionText = false;
    let qCounterGlobal = 0;

    function ensureGroup(name) {
      const trimmed = (name || cleanFallback).trim();
      let g = groups.find((x) => x.topicName.toLowerCase() === trimmed.toLowerCase());
      if (!g) {
        g = { topicName: trimmed, questions: [] };
        groups.push(g);
      }
      return g;
    }

    function detectQuestionScheme(q) {
      if (q.rawLetters.some((l) => /[અબડअबड]/.test(l))) return "abkd";
      return "kkhg";
    }

    function finalizeQuestion() {
      if (!currentQ) return;
      const scheme = detectQuestionScheme(currentQ);

      // Re-index raw options using the detected question scheme (critical for અ/બ/ક/ડ vs ક/ખ/ગ/ઘ!)
      const mappedOpts = {};
      let correctIndex = -1;
      for (const entry of currentQ.rawOpts) {
        const idx = mapLetterToIndex(entry.rawLetter, scheme);
        if (idx >= 0) {
          mappedOpts[idx] = stripCorrectMarker(entry.text);
          if (entry.isMarkedCorrect) correctIndex = idx;
        }
      }

      if (correctIndex < 0 && currentQ.rawAnswer) {
        const parsedAns = parseAnswerToken(currentQ.rawAnswer, scheme);
        if (parsedAns.idx >= 0) {
          correctIndex = parsedAns.idx;
        } else if (parsedAns.text) {
          // Match by exact/substring text
          const target = parsedAns.text.toLowerCase();
          for (let i = 0; i < 4; i++) {
            if (mappedOpts[i] && (mappedOpts[i].toLowerCase() === target || mappedOpts[i].toLowerCase().includes(target) || target.includes(mappedOpts[i].toLowerCase()))) {
              correctIndex = i;
              break;
            }
          }
        }
      }

      if (correctIndex < 0 && keyMap[currentQ.num] !== undefined) {
        correctIndex = keyMap[currentQ.num];
      }
      if (correctIndex < 0 && keyMap[qCounterGlobal] !== undefined) {
        correctIndex = keyMap[qCounterGlobal];
      }

      const filledCount = [0, 1, 2, 3].filter((i) => mappedOpts[i] && mappedOpts[i].trim().length > 0).length;
      if (currentQ.text.trim() && filledCount >= 2) {
        const finalTexts = [0, 1, 2, 3].map((i) =>
          mappedOpts[i] && mappedOpts[i].trim()
            ? mappedOpts[i].trim()
            : `વિકલ્પ ${["A", "B", "C", "D"][i]}`
        );
        const answerMissing = correctIndex < 0 || correctIndex > 3;
        const safeCorrect = answerMissing ? 0 : correctIndex;

        ensureGroup(currentTopic).questions.push({
          id: genId("q"),
          text: currentQ.text.trim(),
          options: finalTexts.map((txt, idx) => ({
            id: genId("opt"),
            text: txt,
            isCorrect: idx === safeCorrect
          })),
          explanation: (currentQ.explanation || "").trim(),
          answerMissing
        });
      }
      currentQ = null;
      lastOptionIdx = -1;
      awaitingQuestionText = false;
    }

    // Flexible topic/chapter headers (supports "પ્રકરણ ૧: બાળ વિકાસ", "Topic: સર્વનામ", "Chapter 2 - ...", etc.)
    const topicKeywordRegex = /^(?:topic|subject|chapter|unit|lesson|section|part|ટોપિક|વિષય|પ્રકરણ|અધ્યાય|એકમ|યુનિટ|ભાગ|વિભાગ)(?:\s*[-–—]?\s*[0-9૦-૯A-Za-z]+)?\s*[:\-–—.]\s*(.+)$/i;
    const hashTopicRegex = /^#{1,3}\s+(.+)$/;
    const bannerTopicRegex = /^={2,}\s*(.+?)\s*={2,}$/;
    const bracketTopicRegex = /^\[([^\]0-9૦-૯]{2,70})\]$/;
    const answerRegex = /^(?:✓|✔|★|•|\s)*(?:ans(?:wer)?|correct(?:\s+answer)?|right\s+answer|key|જવાબ|સાચો\s*જવાબ|પૂર્ણ\s*જવાબ|ઉત્તર|સાચો\s*ઉત્તર|પૂર્ણ\s*ઉત્તર)\s*[:.\-–—=]\s*(.+)$/i;
    const explainRegex = /^(?:💡|\s)*(?:exp(?:lanation)?|note|solution|reason|સમજૂતી|સચોટ\s*સમજૂતી|વિગતવાર\s*સમજૂતી|સ્પષ્ટીકરણ|વિશ્લેષણ|સમજ|નોંધ)\s*[:.\-–—=]\s*(.+)$/i;
    // Question start: "1. text", "(1) text", "પ્રશ્ન ૧: text", "પ્રશ્ન 1 text", "Q.1 text", or standalone "1." / "પ્રશ્ન ૧:"
    const questionStartRegex = /^(?:•|\s)*(?:(?:Q|q|Que|QUE|પ્ર|પ્રશ્ન|પ્ર\.?\s*ક્રમ)\.?\s*[-–—:]?\s*)?[\[(]?([0-9૦-૯०-९]{1,4})[\])]?\s*[.):\-–—]\s*(.*)$/;
    const gujQuestionOnlyRegex = /^(?:•|\s)*(?:Q|q|Que|પ્ર|પ્રશ્ન|પ્ર\.?\s*ક્રમ)\s*\.?\s*[-–—:]?\s*([0-9૦-૯०-९]{1,4})\s*[:.)\-–—]?\s*(.*)$/;
    const singleOptionRegex = /^(?:•|\s)*([\[(]?(?:A|B|C|D|a|b|c|d|અ|બ|ક|ખ|ગ|ઘ|ડ|अ|ब|क|ख|ग|घ|ड)[\]).:\-–—])\s*(.+)$/;
    const numericOptionRegex = /^(?:•|\s)*([\[(]?[1-4][\]).:\-–—])\s*(.+)$/;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // 0) Skip decorative separator lines
      if (/^[\-_=*~•|.]{3,}$/.test(line)) continue;

      // 1) Topic / Chapter headers
      const tm = topicKeywordRegex.exec(line) || bannerTopicRegex.exec(line) || hashTopicRegex.exec(line) || bracketTopicRegex.exec(line);
      if (tm) {
        const candidate = tm[1].replace(/[=#*]/g, "").trim();
        // Filter out summary metadata lines like "કુલ પ્રકરણ: ૧૩ | પ્રકરણ દીઠ પ્રશ્નો: ૩૦"
        if (candidate.length >= 2 && !/^\d+\s*\|/.test(candidate) && !/કુલ\s*પ્રશ્નો/.test(line)) {
          finalizeQuestion();
          currentTopic = candidate;
          ensureGroup(currentTopic);
          continue;
        }
      }

      // 2) Explanation line
      const em = explainRegex.exec(line);
      if (em && currentQ) {
        currentQ.explanation = (currentQ.explanation ? currentQ.explanation + " " : "") + em[1].trim();
        currentQ.inExplanation = true;
        continue;
      }

      // 3) Answer line
      const am = answerRegex.exec(line);
      if (am && currentQ) {
        currentQ.rawAnswer = am[1].trim();
        currentQ.inExplanation = false;
        lastOptionIdx = -1;
        continue;
      }

      // 4) Inline multiple options on same line (do NOT steal lines that start a new numbered question!)
      const looksLikeNewQuestion =
        (gujQuestionOnlyRegex.test(line)) ||
        (questionStartRegex.test(line) && !(currentQ && currentQ.rawOpts.length === 0 && /^(?:•|\s)*[\[(]?1[\])]/.test(line)));
      if (currentQ && !looksLikeNewQuestion) {
        const inline = splitInlineOptions(line);
        if (inline) {
          for (const item of inline) {
            currentQ.rawLetters.push(item.rawLetter);
            currentQ.rawOpts.push({
              rawLetter: item.rawLetter,
              text: item.text,
              isMarkedCorrect: hasCorrectMarker(item.text)
            });
          }
          lastOptionIdx = currentQ.rawOpts.length - 1;
          awaitingQuestionText = false;
          currentQ.inExplanation = false;
          continue;
        }
      }

      // 5) Single option line
      const om = singleOptionRegex.exec(line);
      if (om && currentQ) {
        const marker = om[1];
        const rawOpt = om[2].trim();
        // Ensure marker contains a real delimiter so Gujarati words don't trigger false options
        if (/[().:\[\]\-–—]/.test(marker) && rawOpt) {
          currentQ.rawLetters.push(marker);
          currentQ.rawOpts.push({
            rawLetter: marker,
            text: rawOpt,
            isMarkedCorrect: hasCorrectMarker(rawOpt)
          });
          lastOptionIdx = currentQ.rawOpts.length - 1;
          awaitingQuestionText = false;
          currentQ.inExplanation = false;
          continue;
        }
      }

      // 6) Question start line (handle "પ્રશ્ન ૧ ..." or "1. ...")
      const qmGuj = gujQuestionOnlyRegex.exec(line);
      const qmNum = !qmGuj ? questionStartRegex.exec(line) : null;
      const qm = qmGuj || qmNum;

      if (qm) {
        // Guard against numeric option "1) ..." inside a question that has no options yet?
        // Only treat (1)..(4) as numeric option if currentQ already exists AND has NO letter options AND ends with '?' or already saw '1)'
        const isBareNumOpt = !qmGuj && currentQ && currentQ.rawOpts.length < 4 &&
          !currentQ.rawOpts.some((o) => !/^[1-4]$/.test(normalizeToken(o.rawLetter))) &&
          currentQ.text.includes("?") &&
          /^[1-4]$/.test(toAsciiDigits(qm[1])) &&
          (parseInt(toAsciiDigits(qm[1]), 10) === currentQ.rawOpts.length + 1) &&
          numericOptionRegex.test(line) &&
          !currentQ.rawAnswer;

        if (isBareNumOpt) {
          const nm = numericOptionRegex.exec(line);
          if (nm) {
            currentQ.rawLetters.push(nm[1]);
            currentQ.rawOpts.push({
              rawLetter: nm[1],
              text: nm[2].trim(),
              isMarkedCorrect: hasCorrectMarker(nm[2])
            });
            lastOptionIdx = currentQ.rawOpts.length - 1;
            continue;
          }
        }

        // Ignore summary lines like "કુલ પ્રશ્નો: 390"
        if (!/^(?:કુલ|સંદર્ભ|તારીખ|પાના|પેજ|page)/i.test(line)) {
          const qNum = parseInt(toAsciiDigits(qm[1]), 10);
          const qBody = (qm[2] || "").trim();
          // Don't start a fake question on bare year like "2024 - ..." unless it's small or has Q/પ્રશ્ન prefix
          if (qmGuj || (qNum >= 1 && qNum <= 999)) {
            finalizeQuestion();
            qCounterGlobal++;
            currentQ = {
              num: isNaN(qNum) ? qCounterGlobal : qNum,
              text: qBody,
              rawOpts: [],
              rawLetters: [],
              rawAnswer: "",
              explanation: "",
              inExplanation: false
            };
            awaitingQuestionText = qBody.length === 0;

            // Check if inline options appear on same line after question text
            if (qBody) {
              const inlineInQ = splitInlineOptions(qBody);
              if (inlineInQ) {
                const firstOptPos = qBody.search(/\s[\[(]?(?:A|a|અ|ક|अ)[\]).:\-–—]\s*/);
                if (firstOptPos > 0) {
                  currentQ.text = qBody.slice(0, firstOptPos).trim();
                  for (const item of inlineInQ) {
                    currentQ.rawLetters.push(item.rawLetter);
                    currentQ.rawOpts.push({
                      rawLetter: item.rawLetter,
                      text: item.text,
                      isMarkedCorrect: hasCorrectMarker(item.text)
                    });
                  }
                  lastOptionIdx = currentQ.rawOpts.length - 1;
                }
              }
            }
            continue;
          }
        }
      }

      // 7) Continuation line
      if (currentQ) {
        if (currentQ.inExplanation) {
          currentQ.explanation += " " + line;
        } else if (awaitingQuestionText || currentQ.rawOpts.length === 0) {
          currentQ.text = (currentQ.text ? currentQ.text + "\n" : "") + line;
          awaitingQuestionText = false;
        } else if (lastOptionIdx >= 0 && !currentQ.rawAnswer) {
          const targetOpt = currentQ.rawOpts[lastOptionIdx];
          targetOpt.text += " " + line;
          if (hasCorrectMarker(line)) targetOpt.isMarkedCorrect = true;
        }
      }
    }

    finalizeQuestion();
    return groups.filter((g) => g.questions.length > 0);
  }

  /**
   * Anti-Repeat Answer-Preserving Option Rotation Engine.
   */
  const LETTERS = ["A", "B", "C", "D"];

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function buildShuffledAttempt(testObj, lastCorrectLetterMap) {
    const history = lastCorrectLetterMap || {};
    const newLetterMap = Object.assign({}, history);

    const preparedQuestions = testObj.questions.map((q) => {
      const key = testObj.id + "::" + q.id;
      const prevLetter = history[key] || null;
      const correctOptionObj = q.options.find((o) => o.isCorrect) || q.options[0];

      let bestShuffle = shuffleArray(q.options);
      if (prevLetter && q.options.length > 1) {
        for (let attempt = 0; attempt < 24; attempt++) {
          const candidate = shuffleArray(q.options);
          const idx = candidate.findIndex((o) => o.id === correctOptionObj.id);
          if (LETTERS[idx] !== prevLetter) {
            bestShuffle = candidate;
            break;
          }
        }
        const checkIdx = bestShuffle.findIndex((o) => o.id === correctOptionObj.id);
        if (LETTERS[checkIdx] === prevLetter) {
          const swapIdx = (checkIdx + 1 + Math.floor(Math.random() * (bestShuffle.length - 1))) % bestShuffle.length;
          const tmp = bestShuffle[checkIdx];
          bestShuffle[checkIdx] = bestShuffle[swapIdx];
          bestShuffle[swapIdx] = tmp;
        }
      }

      const labeledOptions = bestShuffle.map((opt, idx) => ({
        id: opt.id,
        letter: LETTERS[idx] || String.fromCharCode(65 + idx),
        text: opt.text,
        isCorrect: opt.id === correctOptionObj.id
      }));

      const newCorrectLetter = (labeledOptions.find((o) => o.isCorrect) || {}).letter || "A";
      newLetterMap[key] = newCorrectLetter;

      return {
        id: q.id,
        text: q.text,
        explanation: q.explanation || "",
        options: labeledOptions,
        correctOptionId: correctOptionObj.id,
        correctLetter: newCorrectLetter,
        previousCorrectLetter: prevLetter
      };
    });

    return {
      preparedQuestions,
      updatedLetterMap: newLetterMap
    };
  }

  function calculateResult(preparedQuestions, answersMap, marksPerQuestion, negativeMarking) {
    const mpq = Number(marksPerQuestion) > 0 ? Number(marksPerQuestion) : 1;
    const neg = Number(negativeMarking) >= 0 ? Number(negativeMarking) : 0.25;

    let correct = 0;
    let wrong = 0;
    let skipped = 0;

    const details = preparedQuestions.map((q) => {
      const chosenId = answersMap[q.id] || null;
      const chosenOpt = q.options.find((o) => o.id === chosenId) || null;
      let status = "skipped";
      if (!chosenOpt) {
        skipped++;
      } else if (chosenOpt.isCorrect) {
        correct++;
        status = "correct";
      } else {
        wrong++;
        status = "wrong";
      }
      return {
        questionId: q.id,
        questionText: q.text,
        options: q.options,
        chosenOptionId: chosenId,
        chosenLetter: chosenOpt ? chosenOpt.letter : null,
        correctLetter: q.correctLetter,
        correctText: (q.options.find((o) => o.isCorrect) || {}).text || "",
        explanation: q.explanation || "",
        status
      };
    });

    const totalQuestions = preparedQuestions.length;
    const maxMarks = round2(totalQuestions * mpq);
    const positiveMarks = round2(correct * mpq);
    const negativeMarks = round2(wrong * neg);
    const finalScore = round2(positiveMarks - negativeMarks);
    const percentage = maxMarks > 0 ? round2((finalScore / maxMarks) * 100) : 0;

    return {
      totalQuestions,
      correct,
      wrong,
      skipped,
      marksPerQuestion: mpq,
      negativeMarking: neg,
      maxMarks,
      positiveMarks,
      negativeMarks,
      finalScore,
      percentage,
      details
    };
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  global.GyaniParser = {
    genId,
    LETTERS,
    parseTextToTopicGroups,
    buildShuffledAttempt,
    calculateResult,
    round2
  };
})(window);
