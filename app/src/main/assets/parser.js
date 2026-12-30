/* Smart Gujarati & English PDF/Text -> Multi-Topic Mock Test Parser
 * + Anti-Repeat Answer-Preserving Option Rotation Engine
 */
(function (global) {
  "use strict";

  const GUJARATI_DIGITS = {
    "૦": "0", "૧": "1", "૨": "2", "૩": "3", "૪": "4",
    "૫": "5", "૬": "6", "૭": "7", "૮": "8", "૯": "9"
  };

  function toAsciiDigits(str) {
    return String(str || "").replace(/[૦-૯]/g, (ch) => GUJARATI_DIGITS[ch] || ch);
  }

  function genId(prefix) {
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  // Normalize option letter token (A/B/C/D, a/b/c/d, ક/ખ/ગ/ઘ, 1/2/3/4) -> 0..3
  function mapLetterToIndex(token) {
    if (!token) return -1;
    const t = toAsciiDigits(String(token).trim()).replace(/[().:\[\]*✓✔]/g, "").toUpperCase();
    if (t === "A" || t === "ક" || t === "1") return 0;
    if (t === "B" || t === "ખ" || t === "2") return 1;
    if (t === "C" || t === "ગ" || t === "3") return 2;
    if (t === "D" || t === "ઘ" || t === "4") return 3;
    return -1;
  }

  function hasCorrectMarker(str) {
    return /(\*|✓|✔|\[correct\]|\(સાચો\)|\(correct\)|\(ans\))\s*$/i.test(str.trim());
  }

  function stripCorrectMarker(str) {
    return str.trim().replace(/(\*|✓|✔|\[correct\]|\(સાચો\)|\(correct\)|\(ans\))\s*$/i, "").trim();
  }

  // Extract inline options like: "A) હું  B) તું  C) સુંદર  D) ઝડપથી"
  function splitInlineOptions(line) {
    const regex = /(?:^|\s)[\[(]?(A|B|C|D|a|b|c|d|ક|ખ|ગ|ઘ)[\]).:\-]\s+/g;
    const matches = [];
    let m;
    while ((m = regex.exec(line)) !== null) {
      matches.push({
        idx: m.index + (m[0].startsWith(" ") ? 1 : 0),
        end: m.index + m[0].length,
        letter: m[1]
      });
    }
    if (matches.length < 2) return null;
    const result = [];
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].end;
      const stop = i + 1 < matches.length ? matches[i + 1].idx : line.length;
      const optIdx = mapLetterToIndex(matches[i].letter);
      const rawText = line.slice(start, stop).trim();
      if (optIdx >= 0 && rawText) {
        result.push({ optIdx, text: rawText });
      }
    }
    return result.length >= 2 ? result : null;
  }

  // Parse trailing Answer Key block like "Answer Key: 1-B, 2-A, 3-C" or "જવાબવહી:\n1. B\n2. C"
  function extractAnswerKeySection(rawText) {
    const keyMap = {};
    const markerRegex = /(?:^|\n)\s*(?:answer\s*key|ans\s*key|જવાબવહી|જવાબ\s*કી|ઉત્તરવહી)\s*[:\-–—]?\s*([\s\S]*)$/i;
    const match = markerRegex.exec(rawText);
    if (!match) return { bodyText: rawText, keyMap };

    const keyBlock = match[1];
    const bodyText = rawText.slice(0, match.index).trim();
    const pairRegex = /([0-9૦-૯]+)\s*[.\-–—:)=]\s*[\[(]?(A|B|C|D|a|b|c|d|ક|ખ|ગ|ઘ|1|2|3|4)[\])]?/g;
    let pm;
    while ((pm = pairRegex.exec(keyBlock)) !== null) {
      const qNum = parseInt(toAsciiDigits(pm[1]), 10);
      const optIdx = mapLetterToIndex(pm[2]);
      if (!isNaN(qNum) && optIdx >= 0) {
        keyMap[qNum] = optIdx;
      }
    }
    return { bodyText, keyMap };
  }

  /**
   * Main parser: takes raw PDF/text and splits into topic groups:
   * Returns: Array<{ topicName: string, questions: Array<Question> }>
   */
  function parseTextToTopicGroups(rawInput, fallbackTopicName) {
    const cleanFallback = (fallbackTopicName || "સામાન્ય મોક ટેસ્ટ").trim();
    const normalized = String(rawInput || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\u00A0/g, " ")
      .trim();

    if (!normalized) return [];

    const { bodyText, keyMap } = extractAnswerKeySection(normalized);
    const lines = bodyText.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);

    const groups = [];
    let currentTopic = cleanFallback;
    let currentGroup = null;
    let currentQ = null;
    let qCounterGlobal = 0;

    function ensureGroup(name) {
      const trimmed = (name || cleanFallback).trim();
      let g = groups.find((x) => x.topicName.toLowerCase() === trimmed.toLowerCase());
      if (!g) {
        g = { topicName: trimmed, questions: [] };
        groups.push(g);
      }
      currentGroup = g;
      return g;
    }

    function finalizeQuestion() {
      if (!currentQ) return;
      // Ensure we have 4 option slots
      const opts = [0, 1, 2, 3].map((i) => currentQ.optsMap[i] || "");
      const filledCount = opts.filter((t) => t && t.trim().length > 0).length;
      if (currentQ.text.trim() && filledCount >= 2) {
        // Fill missing slots only if 2 or 3 options were detected
        const finalTexts = opts.map((t, idx) =>
          t && t.trim() ? stripCorrectMarker(t) : `વિકલ્પ ${["A", "B", "C", "D"][idx]}`
        );

        let correctIndex = currentQ.correctIndex;
        if (correctIndex < 0 && keyMap[currentQ.num] !== undefined) {
          correctIndex = keyMap[currentQ.num];
        }
        if (correctIndex < 0 && keyMap[qCounterGlobal] !== undefined) {
          correctIndex = keyMap[qCounterGlobal];
        }
        if (correctIndex < 0 || correctIndex > 3) {
          // If answer text was given directly instead of letter, match it
          if (currentQ.answerRawText) {
            const target = currentQ.answerRawText.toLowerCase();
            const matchedIdx = finalTexts.findIndex((t) => t.toLowerCase() === target || t.toLowerCase().includes(target));
            correctIndex = matchedIdx >= 0 ? matchedIdx : 0;
          } else {
            correctIndex = 0;
          }
        }

        ensureGroup(currentTopic).questions.push({
          id: genId("q"),
          text: currentQ.text.trim(),
          options: finalTexts.map((txt, idx) => ({
            id: genId("opt"),
            text: txt,
            isCorrect: idx === correctIndex
          })),
          explanation: (currentQ.explanation || "").trim(),
          answerMissing: currentQ.correctIndex < 0 && keyMap[currentQ.num] === undefined && keyMap[qCounterGlobal] === undefined && !currentQ.answerRawText
        });
      }
      currentQ = null;
    }

    const topicRegex = /^(?:topic|subject|chapter|unit|ટોપિક|વિષય|પ્રકરણ|અધ્યાય|ભાગ)\s*[:\-–—]\s*(.+)$/i;
    const hashTopicRegex = /^#{1,3}\s+(.+)$/;
    const bannerTopicRegex = /^===\s*(.+?)\s*===$/;
    const bracketTopicRegex = /^\[([^\]0-9]{2,60})\]$/;
    const answerRegex = /^(?:ans(?:wer)?|correct(?:\s+answer)?|જવાબ|સાચો\s*જવાબ|ઉત્તર|સાચો\s*ઉત્તર)\s*[:.\-–—=]\s*(.+)$/i;
    const explainRegex = /^(?:exp(?:lanation)?|note|solution|સમજૂતી|વિશ્લેષણ|નોંધ)\s*[:.\-–—]\s*(.+)$/i;
    const questionStartRegex = /^(?:(?:Q|q|પ્ર|પ્રશ્ન)\.?\s*)?([0-9૦-૯]+)\s*[.):\-–—]\s+(.+)$/;
    const singleOptionRegex = /^[\[(]?(A|B|C|D|a|b|c|d|ક|ખ|ગ|ઘ)[\]).:\-]\s+(.+)$/;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // 1) Topic headers
      let tm = topicRegex.exec(line) || bannerTopicRegex.exec(line) || hashTopicRegex.exec(line) || bracketTopicRegex.exec(line);
      if (tm) {
        finalizeQuestion();
        const candidate = tm[1].replace(/[=#*]/g, "").trim();
        if (candidate.length >= 2) {
          currentTopic = candidate;
          ensureGroup(currentTopic);
          continue;
        }
      }

      // 2) Answer line
      const am = answerRegex.exec(line);
      if (am && currentQ) {
        const val = am[1].trim();
        const firstTokenMatch = /^[\[(]?(A|B|C|D|a|b|c|d|ક|ખ|ગ|ઘ|1|2|3|4)[\]).:\-\s]?/i.exec(val);
        const letterIdx = firstTokenMatch ? mapLetterToIndex(firstTokenMatch[1]) : -1;
        if (letterIdx >= 0 && val.length <= 6) {
          currentQ.correctIndex = letterIdx;
        } else if (letterIdx >= 0 && /^[\[(]?(A|B|C|D|a|b|c|d|ક|ખ|ગ|ઘ)[\]).:\-]\s+/i.test(val)) {
          currentQ.correctIndex = letterIdx;
        } else {
          currentQ.answerRawText = val;
        }
        continue;
      }

      // 3) Explanation line
      const em = explainRegex.exec(line);
      if (em && currentQ) {
        currentQ.explanation = (currentQ.explanation ? currentQ.explanation + " " : "") + em[1].trim();
        continue;
      }

      // 4) Inline multiple options on same line
      if (currentQ) {
        const inline = splitInlineOptions(line);
        if (inline) {
          for (const item of inline) {
            if (hasCorrectMarker(item.text)) {
              currentQ.correctIndex = item.optIdx;
            }
            currentQ.optsMap[item.optIdx] = stripCorrectMarker(item.text);
          }
          continue;
        }
      }

      // 5) Single option line
      const om = singleOptionRegex.exec(line);
      if (om && currentQ) {
        const optIdx = mapLetterToIndex(om[1]);
        const rawOpt = om[2].trim();
        if (optIdx >= 0) {
          if (hasCorrectMarker(rawOpt)) {
            currentQ.correctIndex = optIdx;
          }
          currentQ.optsMap[optIdx] = stripCorrectMarker(rawOpt);
          continue;
        }
      }

      // 6) Question start line (handle numeric options 1)..4) only if we already have a question & no options yet? Usually A/B/C/D)
      const qm = questionStartRegex.exec(line);
      if (qm) {
        finalizeQuestion();
        qCounterGlobal++;
        const qNum = parseInt(toAsciiDigits(qm[1]), 10);
        const qBody = qm[2].trim();
        currentQ = {
          num: isNaN(qNum) ? qCounterGlobal : qNum,
          text: qBody,
          optsMap: {},
          correctIndex: -1,
          answerRawText: "",
          explanation: ""
        };
        // Check if inline options appear on same line after question text
        const inlineInQ = splitInlineOptions(qBody);
        if (inlineInQ) {
          const firstMatchPos = qBody.search(/\s[\[(]?(A|a|ક)[\]).:\-]\s+/);
          if (firstMatchPos > 0) {
            currentQ.text = qBody.slice(0, firstMatchPos).trim();
            for (const item of inlineInQ) {
              if (hasCorrectMarker(item.text)) currentQ.correctIndex = item.optIdx;
              currentQ.optsMap[item.optIdx] = stripCorrectMarker(item.text);
            }
          }
        }
        continue;
      }

      // 7) Continuation line
      if (currentQ) {
        const filledKeys = Object.keys(currentQ.optsMap);
        if (filledKeys.length === 0) {
          currentQ.text += "\n" + line;
        } else if (currentQ.explanation) {
          currentQ.explanation += " " + line;
        }
      }
    }

    finalizeQuestion();
    return groups.filter((g) => g.questions.length > 0);
  }

  /**
   * Anti-Repeat Answer-Preserving Option Rotation Engine.
   * For every question:
   * - Randomly shuffles the 4 options using Fisher-Yates.
   * - Guarantees the exact correct answer text lands on a DIFFERENT display letter (A/B/C/D)
   *   than the previous attempt whenever possible!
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
      // Try up to 24 shuffles to ensure correct answer is NOT at prevLetter
      if (prevLetter && q.options.length > 1) {
        for (let attempt = 0; attempt < 24; attempt++) {
          const candidate = shuffleArray(q.options);
          const idx = candidate.findIndex((o) => o.id === correctOptionObj.id);
          if (LETTERS[idx] !== prevLetter) {
            bestShuffle = candidate;
            break;
          }
        }
        // Deterministic fallback guarantee if random somehow kept same letter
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
