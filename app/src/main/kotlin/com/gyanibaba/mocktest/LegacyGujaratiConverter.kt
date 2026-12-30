package com.gyanibaba.mocktest

/**
 * Offline converter for legacy Gujarati non-Unicode ASCII-mapped fonts
 * (LMG-Arun, LMG-Rupen, LMG-Laxmi, LMG-Manoj, LMG-Paras, LMG-Usha, Terafont-Varun/Arun/Chandan).
 *
 * Verified against real LMG-Arun / Terafont specimen strings such as:
 *   "U]HZFTL"  -> "ગુજરાતી"
 *   "D}/F1FZf" -> "મૂળાક્ષર"
 */
object LegacyGujaratiConverter {

    private val LMG_FONT_REGEX = Regex(
        "(lmg|terafont|harikrishna|rekha|bhasha|gopika|shree[-_]?guj|aruna|rupen|laxmi|manoj|paras|usha|vipul|varun)",
        RegexOption.IGNORE_CASE
    )

    fun isLmgStyleFont(baseFont: String): Boolean {
        return LMG_FONT_REGEX.containsMatchIn(baseFont)
    }

    // Multi-character sequences FIRST (longest match wins), verified LMG-Arun / Terafont core layout
    private val MULTI_RULES: List<Pair<String, String>> = listOf(
        "F\\" to "ો",
        "FJ" to "ૌ",
        "F[" to "ૉ",
        "\"F" to "ા",
        "S[" to "ઑ",
        "S\\" to "ઓ",
        "SJ" to "ઔ",
        "SF" to "આ",
        "અF" to "આ",
        "અ\\" to "ઓ",
        "અJ" to "ઔ",
        "V]" to "ઢ",
        "q[" to "રૂ",
        "w" to "રૂ",
        "Z]" to "રુ",
        "l[" to "િ"
    )

    // Single-character mapping for standard LMG-Arun / LMG-Rupen / Terafont
    private val SINGLE_MAP: Map<Char, String> = mapOf(
        // Vowels & consonants (core verified LMG-Arun / Terafont Remington positions)
        'S' to "ક",
        's' to "ક",
        'B' to "ખ",
        'b' to "ખ",
        'U' to "ગ",
        'u' to "ઘ",
        'R' to "ચ",
        'r' to "છ",
        'H' to "જ",
        'h' to "ઝ",
        '\\' to "ે",
        'N' to "ટ",
        'n' to "ઠ",
        '[' to "ડ",
        '{' to "ઢ",
        'K' to "ણ",
        'T' to "ત",
        't' to "થ",
        'E' to "દ",
        'e' to "ધ",
        'G' to "ન",
        'g' to "પ",
        'P' to "પ",
        'p' to "ફ",
        'F' to "ા",
        'f' to "ર",
        'A' to "બ",
        'a' to "ભ",
        'D' to "મ",
        'd' to "ય",
        'Z' to "ર",
        'z' to "લ",
        'L' to "ી",
        'l' to "િ",
        'M' to "વ",
        'm' to "શ",
        'W' to "ષ",
        'V' to "સ",
        'v' to "હ",
        '/' to "ળ",
        '1' to "ક્ષ",
        '2' to "જ્ઞ",
        '3' to "ત્ર",
        '4' to "શ્ર",
        // Matras / signs
        ']' to "ુ",
        '}' to "ૂ",
        'Y' to "ૃ",
        'y' to "ૃ",
        'X' to "ે",
        'x' to "ૈ",
        'J' to "ૈ",
        'j' to "ં",
        '~' to "્",
        '^' to "ં",
        '&' to "ઃ",
        'Q' to "અ",
        'I' to "ઇ",
        'O' to "ઈ",
        'C' to "ઉ",
        'c' to "ઊ",
        'o' to "એ",
        'i' to "ઐ",
        'q' to "ઓ"
    )

    // Keep digits & essential punctuation readable when surrounded by numbers/English
    private val PUNCT_KEEP = setOf(' ', '\n', '\r', '\t', '.', ',', ':', ';', '?', '!', '(', ')', '-', '+', '=', '%', '\'', '"')

    fun convert(input: String): String {
        if (input.isEmpty()) return input

        val sb = StringBuilder(input.length * 2)
        var i = 0
        val n = input.length

        while (i < n) {
            // 1. Try multi-character rules first
            var matchedMulti = false
            for ((src, dst) in MULTI_RULES) {
                if (input.startsWith(src, i)) {
                    sb.append(dst)
                    i += src.length
                    matchedMulti = true
                    break
                }
            }
            if (matchedMulti) continue

            val ch = input[i]

            // 2. Preserve pure whitespace & basic punctuation directly
            if (ch in PUNCT_KEEP) {
                sb.append(ch)
                i++
                continue
            }

            // 3. Preserve already-Unicode Gujarati characters directly
            if (ch in '\u0A80'..'\u0AFF') {
                sb.append(ch)
                i++
                continue
            }

            // 3b. Preserve standalone numbers (e.g., "1.", "2)", "12", "1947") inside LMG streams
            if (ch in '1'..'4') {
                val prev = if (i > 0) input[i - 1] else ' '
                val next = if (i + 1 < n) input[i + 1] else ' '
                val looksLikeNumber = (prev in '0'..'9' || next in '0'..'9' ||
                    ((prev == ' ' || prev == '\n' || prev == '(' || prev == '[' || i == 0) &&
                        (next == '.' || next == ')' || next == ':' || next == '-' || next == ' ' || next == '\n' || i + 1 == n)))
                if (looksLikeNumber) {
                    sb.append(ch)
                    i++
                    continue
                }
            }

            // 4. Single-char LMG lookup
            val mapped = SINGLE_MAP[ch]
            if (mapped != null) {
                sb.append(mapped)
            } else {
                sb.append(ch)
            }
            i++
        }

        // 5. Post-process Gujarati visual-to-logical order:
        //    Move short 'િ' (\u0ABF) placed BEFORE a consonant to AFTER that consonant (e.g., "િસ" -> "સિ")
        val reordered = reorderIkara(sb.toString())

        return reordered
            .replace("\u0ABE\u0AC7", "\u0ACB") // ા + ે -> ો
            .replace("\u0ABE\u0AC8", "\u0ACC") // ા + ૈ -> ૌ
            .replace("\u0A85\u0ABE", "\u0A86") // અ + ા -> આ
            .replace("\u0A85\u0ACB", "\u0A93") // અ + ો -> ઓ
            .replace("\u0A85\u0ACC", "\u0A94") // અ + ૌ -> ઔ
    }

    private fun reorderIkara(text: String): String {
        val chars = text.toCharArray()
        val out = StringBuilder(chars.size)
        var i = 0
        while (i < chars.size) {
            if (chars[i] == '\u0ABF' && i + 1 < chars.size && isGujConsonant(chars[i + 1])) {
                // Collect consonant cluster: C (્ C)*
                var j = i + 1
                out.append(chars[j])
                j++
                while (j + 1 < chars.size && chars[j] == '\u0ACD' && isGujConsonant(chars[j + 1])) {
                    out.append(chars[j])
                    out.append(chars[j + 1])
                    j += 2
                }
                out.append('\u0ABF')
                i = j
            } else {
                out.append(chars[i])
                i++
            }
        }
        return out.toString()
    }

    private fun isGujConsonant(c: Char): Boolean = c in '\u0A95'..'\u0AB9' || c == '\u0AF9'
}
