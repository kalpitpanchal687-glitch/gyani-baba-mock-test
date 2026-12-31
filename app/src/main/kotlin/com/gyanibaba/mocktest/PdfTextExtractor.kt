package com.gyanibaba.mocktest

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.nio.charset.Charset
import java.nio.charset.StandardCharsets
import java.util.zip.Inflater
import java.util.zip.InflaterInputStream

/**
 * Pure-Kotlin PDF & TXT text extractor (v3) with AUTOMATIC EMBEDDED FONT PRESERVATION.
 *
 * - For Unicode PDFs (Noto Sans Gujarati, Shruti, Nirmala UI, Google Docs, Chrome, Word):
 *   extracts clean Unicode text using per-font /ToUnicode CMaps + /ObjStm + /ActualText.
 * - For non-Unicode / legacy fonts (LMG-Arun, LMG-Rupen, LMG-ArunA, Terafont, Gopika, Shree-Guj, etc.):
 *   AUTOMATICALLY extracts the PDF's own embedded TrueType/OpenType font (/FontFile2 /FontFile3)
 *   into @font-face data URLs and preserves exact raw character codes inside ⟦pf_N⟧...⟦/pf_N⟧ tags,
 *   so the mock test renders 100% identically to the original PDF with ZERO language change!
 * - Only falls back to LegacyGujaratiConverter if a legacy font has NO embedded font binary at all.
 */
object PdfTextExtractor {

    data class ExtractionResult(
        val ok: Boolean,
        val text: String,
        val method: String,
        val error: String? = null,
        val info: String? = null,
        val embeddedFonts: Map<String, String> = emptyMap()
    )

    private enum class TtfCmapMode { NONE, UNICODE, SYMBOL_PUA }

    private data class PdfObj(
        val num: Int,
        val dict: String,
        val streamBytes: ByteArray?
    )

    private data class CodeRange(val min: Int, val max: Int, val byteLen: Int)

    private class FontCMap(
        val map: MutableMap<Int, String> = HashMap(),
        val ranges: MutableList<CodeRange> = ArrayList(),
        var minLen: Int = 1,
        var maxLen: Int = 1
    ) {
        fun hasTwoByte(): Boolean = maxLen >= 2

        fun decode(bytes: ByteArray): String {
            if (bytes.isEmpty()) return ""
            // Handle UTF-16BE BOM directly if present
            if (bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()) {
                return String(bytes, 2, bytes.size - 2, Charset.forName("UTF-16BE"))
            }
            val sb = StringBuilder()
            var i = 0
            while (i < bytes.size) {
                var matched = false
                // Try matching longest codespace range first
                val tryLenMax = minOf(maxLen, bytes.size - i)
                for (len in tryLenMax downTo 1) {
                    var code = 0
                    for (k in 0 until len) {
                        code = (code shl 8) or (bytes[i + k].toInt() and 0xFF)
                    }
                    val mapped = map[code]
                    if (mapped != null) {
                        sb.append(mapped)
                        i += len
                        matched = true
                        break
                    }
                    if (len == maxLen && ranges.any { it.byteLen == len && code in it.min..it.max }) {
                        // For 2-byte Identity-H CIDFonts, unmapped GIDs are internal font glyph IDs, NOT ASCII!
                        if (maxLen == 1 && code in 0x20..0x7E) sb.append(code.toChar())
                        else if (code in 0x0A80..0x0AFF) sb.append(code.toChar())
                        i += len
                        matched = true
                        break
                    }
                }
                if (!matched) {
                    val step = if (maxLen >= 2 && i + 1 < bytes.size) 2 else 1
                    if (step == 1) {
                        val b = bytes[i].toInt() and 0xFF
                        if (b == 0x09 || b == 0x0A || b == 0x0D || (maxLen == 1 && b in 0x20..0x7E)) {
                            sb.append(b.toChar())
                        }
                    }
                    i += step
                }
            }
            return sb.toString()
        }
    }

    private data class FontInfo(
        val objNum: Int,
        val baseFont: String,
        val isIdentityH: Boolean,
        val hasToUnicode: Boolean,
        val cMap: FontCMap?,
        val differences: Map<Int, String> = emptyMap(),
        val encodingName: String = "",
        val embeddedFontKey: String? = null,
        val embeddedFontDataUrl: String? = null,
        val ttfCmapMode: TtfCmapMode = TtfCmapMode.NONE
    ) {
        val isLegacyLmg: Boolean
            get() = !hasToUnicode && LegacyGujaratiConverter.isLmgStyleFont(baseFont)

        val useEmbeddedFont: Boolean
            get() = isLegacyLmg && embeddedFontKey != null && embeddedFontDataUrl != null && ttfCmapMode != TtfCmapMode.NONE

        fun decodeBytes(bytes: ByteArray): String {
            if (bytes.isEmpty()) return ""
            // Always honor UTF-16BE BOM
            if (bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()) {
                return String(bytes, 2, bytes.size - 2, Charset.forName("UTF-16BE"))
            }
            // Prefer font's own ToUnicode CMap for true Unicode fonts
            if (cMap != null && cMap.map.isNotEmpty()) {
                return cMap.decode(bytes)
            }
            // BEST FOR LEGACY FONTS (LMG-Arun, LMG-Rupen, Terafont, Gopika, Shree-Guj, etc.):
            // Render using the PDF's EXACT embedded font so the language NEVER changes!
            if (useEmbeddedFont && embeddedFontKey != null) {
                val sb = StringBuilder()
                val offset = if (ttfCmapMode == TtfCmapMode.SYMBOL_PUA) 0xF000 else 0
                var hasPrintable = false
                for (b in bytes) {
                    val code = b.toInt() and 0xFF
                    if (code == 0x20 || code == 0x09 || code == 0x0A || code == 0x0D) {
                        sb.append(code.toChar())
                    } else if (code in 0x21..0xFF) {
                        sb.append((code + offset).toChar())
                        hasPrintable = true
                    }
                }
                val content = sb.toString()
                return if (hasPrintable) {
                    "⟦$embeddedFontKey⟧$content⟦/$embeddedFontKey⟧"
                } else {
                    content
                }
            }
            // Fallback for legacy Gujarati font ONLY when no embedded TTF binary exists in the PDF
            if (isLegacyLmg) {
                val rawLatin = String(bytes, StandardCharsets.ISO_8859_1)
                return LegacyGujaratiConverter.convert(rawLatin)
            }
            // Next try simple /Differences encoding table
            if (differences.isNotEmpty()) {
                val sb = StringBuilder()
                for (b in bytes) {
                    val code = b.toInt() and 0xFF
                    sb.append(differences[code] ?: winAnsiChar(code))
                }
                return sb.toString()
            }
            // Identity-H with no ToUnicode CMap — check if UTF-16BE Gujarati/ASCII directly
            if (isIdentityH && bytes.size >= 2 && bytes.size % 2 == 0) {
                val utf16 = String(bytes, Charset.forName("UTF-16BE"))
                if (utf16.any { it in '\u0A80'..'\u0AFF' || it in 'A'..'Z' || it in 'a'..'z' || it in '0'..'9' }) {
                    return utf16
                }
            }
            // Check raw UTF-8 Gujarati text
            val utf8 = String(bytes, StandardCharsets.UTF_8)
            if (utf8.any { it in '\u0A80'..'\u0AFF' } && !utf8.contains('\uFFFD')) {
                return utf8
            }
            // Default WinAnsiDecoding (never rejects any font!)
            val sb = StringBuilder()
            for (b in bytes) {
                sb.append(winAnsiChar(b.toInt() and 0xFF))
            }
            return sb.toString()
        }
    }

    private val LEGACY_GUJARATI_FONT_REGEX = Regex(
        "(shree[-_]?guj|lmg[-_]?|gopika|terafont|harikrishna|rekha|bhasha|guj[-_]?kruti|avantika|chandan|arun|vasant|dvaraka|saral[-_]?guj|bharti|kapil|prakash)",
        RegexOption.IGNORE_CASE
    )

    private val ADOBE_GLYPH_MAP = mapOf(
        "space" to " ", "period" to ".", "comma" to ",", "colon" to ":", "semicolon" to ";",
        "question" to "?", "exclam" to "!", "parenleft" to "(", "parenright" to ")",
        "bracketleft" to "[", "bracketright" to "]", "hyphen" to "-", "endash" to "–", "emdash" to "—",
        "slash" to "/", "backslash" to "\\", "plus" to "+", "equal" to "=", "asterisk" to "*",
        "quotesingle" to "'", "quotedbl" to "\"", "quoteright" to "’", "quoteleft" to "‘",
        "quotedblleft" to "“", "quotedblright" to "”", "underscore" to "_", "percent" to "%",
        "zero" to "0", "one" to "1", "two" to "2", "three" to "3", "four" to "4",
        "five" to "5", "six" to "6", "seven" to "7", "eight" to "8", "nine" to "9",
        "A" to "A", "B" to "B", "C" to "C", "D" to "D", "E" to "E", "F" to "F", "G" to "G",
        "H" to "H", "I" to "I", "J" to "J", "K" to "K", "L" to "L", "M" to "M", "N" to "N",
        "O" to "O", "P" to "P", "Q" to "Q", "R" to "R", "S" to "S", "T" to "T", "U" to "U",
        "V" to "V", "W" to "W", "X" to "X", "Y" to "Y", "Z" to "Z",
        "a" to "a", "b" to "b", "c" to "c", "d" to "d", "e" to "e", "f" to "f", "g" to "g",
        "h" to "h", "i" to "i", "j" to "j", "k" to "k", "l" to "l", "m" to "m", "n" to "n",
        "o" to "o", "p" to "p", "q" to "q", "r" to "r", "s" to "s", "t" to "t", "u" to "u",
        "v" to "v", "w" to "w", "x" to "x", "y" to "y", "z" to "z"
    )

    fun extractPlainText(bytes: ByteArray): ExtractionResult {
        if (bytes.isEmpty()) {
            return ExtractionResult(false, "", "txt", "ફાઇલ ખાલી છે.")
        }
        val text = when {
            bytes.size >= 3 && bytes[0] == 0xEF.toByte() && bytes[1] == 0xBB.toByte() && bytes[2] == 0xBF.toByte() ->
                String(bytes, 3, bytes.size - 3, StandardCharsets.UTF_8)
            bytes.size >= 2 && bytes[0] == 0xFF.toByte() && bytes[1] == 0xFE.toByte() ->
                String(bytes, 2, bytes.size - 2, Charset.forName("UTF-16LE"))
            bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte() ->
                String(bytes, 2, bytes.size - 2, Charset.forName("UTF-16BE"))
            else -> String(bytes, StandardCharsets.UTF_8)
        }
        val cleaned = normalizeGujaratiText(text)
        return if (cleaned.isNotBlank()) {
            ExtractionResult(true, cleaned, "txt")
        } else {
            ExtractionResult(false, "", "txt", "ફાઇલમાં કોઈ વાંચવા યોગ્ય લખાણ મળ્યું નથી.")
        }
    }

    fun extractPdfText(pdfBytes: ByteArray): ExtractionResult {
        if (pdfBytes.size < 8) {
            return ExtractionResult(false, "", "pdf", "PDF ફાઇલ માન્ય નથી અથવા ખાલી છે.")
        }
        return try {
            val latin = String(pdfBytes, StandardCharsets.ISO_8859_1)

            // Reject encrypted PDFs cleanly
            if (latin.contains("/Encrypt ") || latin.contains("/Encrypt<")) {
                return ExtractionResult(
                    false, "", "pdf",
                    "આ PDF પાસવર્ડ-પ્રોટેક્ટેડ (Encrypted) છે. કૃપા કરીને અનલોક PDF પસંદ કરો અથવા Text Paste કરો."
                )
            }

            // 1. Parse all indirect objects (N G obj ... endobj)
            val objMap = parseIndirectObjects(pdfBytes, latin)

            // 2. Unpack compressed Object Streams (/Type /ObjStm) so Font/Page dicts are accessible
            unpackObjectStreams(objMap)

            // 3. Build FontInfo cache keyed by indirect object number
            val fontCache = HashMap<Int, FontInfo>()
            val legacyFontsFound = ArrayList<String>()
            val embeddedFontsMap = LinkedHashMap<String, String>()
            for ((num, obj) in objMap) {
                if (obj.dict.contains("/Type /Font") || obj.dict.contains("/Type/Font") ||
                    obj.dict.contains("/Subtype /Type0") || obj.dict.contains("/Subtype/Type0") ||
                    obj.dict.contains("/Subtype /TrueType") || obj.dict.contains("/Subtype/TrueType") ||
                    obj.dict.contains("/Subtype /Type1") || obj.dict.contains("/Subtype/Type1")
                ) {
                    val info = buildFontInfo(num, obj.dict, objMap)
                    fontCache[num] = info
                    if (!info.hasToUnicode && LEGACY_GUJARATI_FONT_REGEX.containsMatchIn(info.baseFont)) {
                        legacyFontsFound.add(info.baseFont)
                    }
                    if (info.useEmbeddedFont && info.embeddedFontKey != null && info.embeddedFontDataUrl != null) {
                        embeddedFontsMap[info.embeddedFontKey] = info.embeddedFontDataUrl
                    }
                }
            }

            // 4. Find /Pages root via /Catalog or scan for /Type /Page objects
            val pageObjs = collectOrderedPages(objMap)
            val fullText = StringBuilder()

            if (pageObjs.isNotEmpty()) {
                for (page in pageObjs) {
                    val pageFonts = resolveResourceSubDict(page.num, "Font", objMap, fontCache)
                    val pageXObjects = resolveXObjectDict(page.num, objMap)
                    val contentBytesList = resolvePageContents(page.dict, objMap)
                    for (cb in contentBytesList) {
                        val contentStr = String(cb, StandardCharsets.ISO_8859_1)
                        val pageText = parseContentStream(
                            contentStr,
                            pageFonts,
                            pageXObjects,
                            objMap,
                            fontCache,
                            depth = 0
                        )
                        if (pageText.isNotBlank()) {
                            fullText.append(pageText).append("\n\n")
                        }
                    }
                }
            }

            // Fallback: if /Pages tree didn't yield text, try standalone content streams with merged fonts ONLY if safe
            var result = normalizeGujaratiText(fullText.toString())
            if (result.length < 15) {
                val fallbackSb = StringBuilder()
                val singleDefaultFont = if (fontCache.size == 1) fontCache.values.first() else null
                val fallbackFonts = if (singleDefaultFont != null) mapOf("F1" to singleDefaultFont) else emptyMap()
                for ((_, obj) in objMap) {
                    val raw = obj.streamBytes ?: continue
                    val dec = decodeStream(raw, obj.dict) ?: continue
                    val s = String(dec, StandardCharsets.ISO_8859_1)
                    if (s.contains("BT") && s.contains("ET") && (s.contains("Tj") || s.contains("TJ"))) {
                        val txt = parseContentStream(s, fallbackFonts, emptyMap(), objMap, fontCache, 0)
                        if (txt.isNotBlank()) fallbackSb.append(txt).append("\n")
                    }
                }
                val fb = normalizeGujaratiText(fallbackSb.toString())
                if (fb.length > result.length) result = fb
            }

            // Only keep embedded fonts that are actually referenced in the extracted text
            val usedFonts = LinkedHashMap<String, String>()
            for ((k, v) in embeddedFontsMap) {
                if (result.contains("⟦$k⟧")) usedFonts[k] = v
            }

            // Universal font support: NEVER block or fail with a font error!
            if (result.isNotBlank()) {
                val hasGujarati = result.any { it in '\u0A80'..'\u0AFF' }
                val method = when {
                    usedFonts.isNotEmpty() -> "pdf+embedded-font"
                    legacyFontsFound.isNotEmpty() -> "pdf+auto-legacy-unicode"
                    hasGujarati -> "pdf+unicode-gujarati"
                    else -> "pdf+per-font"
                }
                val infoMsg = when {
                    usedFonts.isNotEmpty() ->
                        "PDF ના પોતાના ${usedFonts.size} અસલ ફોન્ટ આપમેળે લોડ થઈ ગયા છે! પ્રિવ્યૂ અને મોક ટેસ્ટમાં PDF જેવી જ મૂળ ભાષા દેખાશે."
                    legacyFontsFound.isNotEmpty() ->
                        "PDF ના ફોન્ટ આપમેળે Unicode ગુજરાતીમાં રૂપાંતરિત થયા છે."
                    else -> null
                }
                ExtractionResult(true, result, method, error = null, info = infoMsg, embeddedFonts = usedFonts)
            } else {
                ExtractionResult(
                    false,
                    "",
                    "pdf",
                    "આ PDF માંથી કોઈ વાંચવા યોગ્ય લખાણ મળ્યું નથી (કદાચ Image-only સ્કેન હોઈ શકે). કૃપા કરીને Text Paste વિકલ્પ વાપરો."
                )
            }
        } catch (e: Exception) {
            ExtractionResult(
                false,
                "",
                "pdf",
                "PDF વાંચવામાં ભૂલ આવી: ${e.message ?: "અજ્ઞાત ભૂલ"}. કૃપા કરીને Text Paste વિકલ્પ વાપરો."
            )
        }
    }

    private fun parseIndirectObjects(pdfBytes: ByteArray, latin: String): MutableMap<Int, PdfObj> {
        val map = LinkedHashMap<Int, PdfObj>()
        val objHeaderRegex = Regex("""(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b""")
        var searchPos = 0

        while (searchPos < latin.length) {
            val match = objHeaderRegex.find(latin, searchPos) ?: break
            val objNum = match.groupValues[1].toIntOrNull()
            val bodyStart = match.range.last + 1
            if (objNum == null) {
                searchPos = bodyStart
                continue
            }

            // Locate dictionary/endobj/stream carefully
            val nextStream = latin.indexOf("stream", bodyStart)
            val nextEndObj = latin.indexOf("endobj", bodyStart)
            if (nextEndObj < 0) break

            val hasStream = nextStream in bodyStart until nextEndObj &&
                (nextStream == bodyStart || latin[nextStream - 1].isWhitespace() || latin[nextStream - 1] == '>' || latin[nextStream - 1] == ']')

            if (hasStream) {
                val dict = latin.substring(bodyStart, nextStream).trim()
                var dataStart = nextStream + 6
                if (dataStart < latin.length && latin[dataStart] == '\r') dataStart++
                if (dataStart < latin.length && latin[dataStart] == '\n') dataStart++

                // Use direct /Length integer when available for exact binary slicing!
                val directLen = extractDirectLength(dict)
                var dataEnd = -1
                var advanceTo = -1

                if (directLen != null && directLen >= 0 && dataStart + directLen <= pdfBytes.size) {
                    val after = dataStart + directLen
                    val lookAhead = latin.substring(after, minOf(latin.length, after + 32))
                    if (lookAhead.contains("endstream")) {
                        dataEnd = after
                        val esPos = latin.indexOf("endstream", after)
                        val eoPos = latin.indexOf("endobj", esPos + 9)
                        advanceTo = if (eoPos >= 0) eoPos + 6 else esPos + 9
                    }
                }

                if (dataEnd < 0) {
                    val esPos = latin.indexOf("endstream", dataStart)
                    if (esPos < 0) {
                        searchPos = nextEndObj + 6
                        continue
                    }
                    var end = esPos
                    if (end > dataStart && latin[end - 1] == '\n') end--
                    if (end > dataStart && latin[end - 1] == '\r') end--
                    dataEnd = end
                    val eoPos = latin.indexOf("endobj", esPos + 9)
                    advanceTo = if (eoPos >= 0) eoPos + 6 else esPos + 9
                }

                val slice = if (dataEnd >= dataStart && dataEnd <= pdfBytes.size) {
                    pdfBytes.copyOfRange(dataStart, dataEnd)
                } else null
                map[objNum] = PdfObj(objNum, dict, slice)
                searchPos = maxOf(bodyStart + 1, advanceTo)
            } else {
                val dict = latin.substring(bodyStart, nextEndObj).trim()
                map[objNum] = PdfObj(objNum, dict, null)
                searchPos = nextEndObj + 6
            }
        }
        return map
    }

    private fun extractDirectLength(dict: String): Int? {
        // Match /Length 1234 (NOT /Length 1234 0 R)
        val m = Regex("""/Length\s+(\d+)(?!\s+\d+\s+R)\b""").find(dict) ?: return null
        return m.groupValues[1].toIntOrNull()
    }

    private fun unpackObjectStreams(objMap: MutableMap<Int, PdfObj>) {
        val objStmList = objMap.values.filter {
            it.streamBytes != null && (it.dict.contains("/Type /ObjStm") || it.dict.contains("/Type/ObjStm"))
        }.toList()

        for (stm in objStmList) {
            val raw = stm.streamBytes ?: continue
            val dec = decodeStream(raw, stm.dict) ?: continue
            val nMatch = Regex("""/N\s+(\d+)""").find(stm.dict) ?: continue
            val firstMatch = Regex("""/First\s+(\d+)""").find(stm.dict) ?: continue
            val count = nMatch.groupValues[1].toIntOrNull() ?: continue
            val first = firstMatch.groupValues[1].toIntOrNull() ?: continue
            if (first <= 0 || first > dec.size || count > 2000) continue

            val header = String(dec, 0, first, StandardCharsets.ISO_8859_1).trim()
            val tokens = header.split(Regex("\\s+")).mapNotNull { it.toIntOrNull() }
            val pairs = ArrayList<Pair<Int, Int>>()
            var idx = 0
            while (idx + 1 < tokens.size && pairs.size < count) {
                pairs.add(Pair(tokens[idx], tokens[idx + 1]))
                idx += 2
            }
            val bodyLen = dec.size - first
            for (pIdx in pairs.indices) {
                val (num, relOff) = pairs[pIdx]
                val nextOff = if (pIdx + 1 < pairs.size) pairs[pIdx + 1].second else bodyLen
                if (relOff in 0..bodyLen && nextOff in relOff..bodyLen && !objMap.containsKey(num)) {
                    val objText = String(dec, first + relOff, nextOff - relOff, StandardCharsets.ISO_8859_1).trim()
                    objMap[num] = PdfObj(num, objText, null)
                }
            }
        }
    }

    private fun decodeStream(raw: ByteArray, dict: String): ByteArray? {
        val filters = extractFilters(dict)
        if (filters.isEmpty()) return raw

        var data: ByteArray = raw
        for (filter in filters) {
            data = when {
                filter.equals("FlateDecode", ignoreCase = true) || filter == "Fl" -> {
                    tryInflate(data) ?: return null
                }
                filter.equals("ASCIIHexDecode", ignoreCase = true) || filter == "AHx" -> {
                    decodeAsciiHex(data)
                }
                else -> data
            }
        }
        return data
    }

    private fun extractFilters(dict: String): List<String> {
        val arrMatch = Regex("""/Filter\s*\[([^\]]+)]""").find(dict)
        if (arrMatch != null) {
            return Regex("""/([A-Za-z0-9]+)""").findAll(arrMatch.groupValues[1])
                .map { it.groupValues[1] }.toList()
        }
        val singleMatch = Regex("""/Filter\s*/([A-Za-z0-9]+)""").find(dict)
        return if (singleMatch != null) listOf(singleMatch.groupValues[1]) else emptyList()
    }

    private fun decodeAsciiHex(data: ByteArray): ByteArray {
        val hex = String(data, StandardCharsets.ISO_8859_1).replace(Regex("[^0-9A-Fa-f]"), "")
        val padded = if (hex.length % 2 == 1) "${hex}0" else hex
        return ByteArray(padded.length / 2) { i ->
            padded.substring(i * 2, i * 2 + 2).toInt(16).toByte()
        }
    }

    private fun buildFontInfo(objNum: Int, dict: String, objMap: Map<Int, PdfObj>): FontInfo {
        val baseFont = Regex("""/BaseFont\s*/([^\s/<>\[\]()]+)""").find(dict)?.groupValues?.get(1) ?: ""
        val encName = Regex("""/Encoding\s*/([^\s/<>\[\]()]+)""").find(dict)?.groupValues?.get(1) ?: ""
        val isIdentityH = encName.contains("Identity-H", ignoreCase = true) ||
            dict.contains("/Identity-H") ||
            dict.contains("/Subtype /Type0") ||
            dict.contains("/Subtype/Type0")

        // Check /ToUnicode on this font object
        var cMap: FontCMap? = null
        val tuRef = Regex("""/ToUnicode\s+(\d+)\s+\d+\s+R""").find(dict)?.groupValues?.get(1)?.toIntOrNull()
        if (tuRef != null) {
            cMap = loadCMapFromObj(tuRef, objMap)
        }

        // Also check /DescendantFonts [N 0 R] for ToUnicode if missing on parent
        if (cMap == null) {
            val descRef = Regex("""/DescendantFonts\s*\[\s*(\d+)\s+\d+\s+R""").find(dict)?.groupValues?.get(1)?.toIntOrNull()
            if (descRef != null) {
                val descDict = objMap[descRef]?.dict ?: ""
                val descTu = Regex("""/ToUnicode\s+(\d+)\s+\d+\s+R""").find(descDict)?.groupValues?.get(1)?.toIntOrNull()
                if (descTu != null) cMap = loadCMapFromObj(descTu, objMap)
            }
        }

        // Parse /Encoding /Differences if present
        val diffs = parseDifferencesEncoding(dict, objMap)

        // For legacy/non-Unicode fonts, extract the PDF's own embedded TrueType/OpenType font!
        val hasToUni = (cMap != null && cMap.map.isNotEmpty())
        var fontKey: String? = null
        var fontDataUrl: String? = null
        var cmapMode: TtfCmapMode = TtfCmapMode.NONE

        if (!hasToUni && LegacyGujaratiConverter.isLmgStyleFont(baseFont)) {
            val extracted = extractEmbeddedFont(objNum, dict, objMap)
            if (extracted != null) {
                fontKey = "pf_$objNum"
                fontDataUrl = extracted.first
                cmapMode = extracted.second
            }
        }

        return FontInfo(
            objNum = objNum,
            baseFont = baseFont,
            isIdentityH = isIdentityH,
            hasToUnicode = hasToUni,
            cMap = cMap,
            differences = diffs,
            encodingName = encName,
            embeddedFontKey = fontKey,
            embeddedFontDataUrl = fontDataUrl,
            ttfCmapMode = cmapMode
        )
    }

    private fun extractEmbeddedFont(
        objNum: Int,
        fontDict: String,
        objMap: Map<Int, PdfObj>
    ): Pair<String, TtfCmapMode>? {
        return try {
            // Find /FontDescriptor directly on this font or via /DescendantFonts
            var descDict: String? = resolveFontDescriptorDict(fontDict, objMap)
            if (descDict == null) {
                val descRef = Regex("""/DescendantFonts\s*\[\s*(\d+)\s+\d+\s+R""").find(fontDict)?.groupValues?.get(1)?.toIntOrNull()
                if (descRef != null) {
                    val cidDict = objMap[descRef]?.dict ?: ""
                    descDict = resolveFontDescriptorDict(cidDict, objMap)
                }
            }
            if (descDict == null) return null

            // Prefer /FontFile2 (TrueType TTF) then /FontFile3 (OpenType OTF/CFF)
            val ff2Ref = Regex("""/FontFile2\s+(\d+)\s+\d+\s+R""").find(descDict)?.groupValues?.get(1)?.toIntOrNull()
            val ff3Ref = Regex("""/FontFile3\s+(\d+)\s+\d+\s+R""").find(descDict)?.groupValues?.get(1)?.toIntOrNull()
            val fontFileObj = (ff2Ref ?: ff3Ref)?.let { objMap[it] } ?: return null
            val raw = fontFileObj.streamBytes ?: return null
            val bytes = decodeStream(raw, fontFileObj.dict) ?: return null
            if (bytes.size < 64 || bytes.size > 1_500_000) return null

            // Verify TrueType / OpenType magic header
            val isTtf = (bytes[0] == 0x00.toByte() && bytes[1] == 0x01.toByte() && bytes[2] == 0x00.toByte() && bytes[3] == 0x00.toByte()) ||
                (bytes[0] == 't'.code.toByte() && bytes[1] == 'r'.code.toByte() && bytes[2] == 'u'.code.toByte() && bytes[3] == 'e'.code.toByte())
            val isOtf = bytes[0] == 'O'.code.toByte() && bytes[1] == 'T'.code.toByte() && bytes[2] == 'T'.code.toByte() && bytes[3] == 'O'.code.toByte()
            if (!isTtf && !isOtf) return null

            val mode = detectTtfCmapMode(bytes)
            if (mode == TtfCmapMode.NONE) return null

            val mime = if (isOtf) "font/otf" else "font/ttf"
            val b64 = encodeBase64(bytes)
            Pair("data:$mime;base64,$b64", mode)
        } catch (_: Throwable) {
            null
        }
    }

    private fun resolveFontDescriptorDict(dict: String, objMap: Map<Int, PdfObj>): String? {
        val ref = Regex("""/FontDescriptor\s+(\d+)\s+\d+\s+R""").find(dict)?.groupValues?.get(1)?.toIntOrNull()
        if (ref != null) return objMap[ref]?.dict
        val idx = dict.indexOf("/FontDescriptor")
        if (idx < 0) return null
        val start = dict.indexOf("<<", idx)
        if (start < 0) return null
        return extractBalancedDict(dict, start)
    }

    private fun detectTtfCmapMode(bytes: ByteArray): TtfCmapMode {
        if (bytes.size < 12) return TtfCmapMode.NONE
        val numTables = u16(bytes, 4)
        var cmapOffset = -1
        for (i in 0 until numTables) {
            val rec = 12 + i * 16
            if (rec + 16 > bytes.size) break
            if (bytes[rec] == 'c'.code.toByte() &&
                bytes[rec + 1] == 'm'.code.toByte() &&
                bytes[rec + 2] == 'a'.code.toByte() &&
                bytes[rec + 3] == 'p'.code.toByte()
            ) {
                cmapOffset = u32(bytes, rec + 8)
                break
            }
        }
        if (cmapOffset < 0 || cmapOffset + 4 > bytes.size) return TtfCmapMode.NONE
        val numSub = u16(bytes, cmapOffset + 2)
        var hasSymbol = false
        var hasUnicode = false
        var hasMacRoman = false
        for (i in 0 until numSub) {
            val rec = cmapOffset + 4 + i * 8
            if (rec + 8 > bytes.size) break
            val platformId = u16(bytes, rec)
            val encodingId = u16(bytes, rec + 2)
            when {
                platformId == 3 && encodingId == 0 -> hasSymbol = true
                platformId == 3 && (encodingId == 1 || encodingId == 10) -> hasUnicode = true
                platformId == 0 -> hasUnicode = true
                platformId == 1 && encodingId == 0 -> hasMacRoman = true
            }
        }
        return when {
            hasSymbol && !hasUnicode -> TtfCmapMode.SYMBOL_PUA
            hasUnicode || hasMacRoman -> TtfCmapMode.UNICODE
            hasSymbol -> TtfCmapMode.SYMBOL_PUA
            else -> TtfCmapMode.NONE
        }
    }

    private fun u16(b: ByteArray, off: Int): Int =
        ((b[off].toInt() and 0xFF) shl 8) or (b[off + 1].toInt() and 0xFF)

    private fun u32(b: ByteArray, off: Int): Int =
        ((b[off].toInt() and 0xFF) shl 24) or
            ((b[off + 1].toInt() and 0xFF) shl 16) or
            ((b[off + 2].toInt() and 0xFF) shl 8) or
            (b[off + 3].toInt() and 0xFF)

    private val B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

    private fun encodeBase64(data: ByteArray): String {
        val sb = StringBuilder(((data.size + 2) / 3) * 4)
        var i = 0
        while (i < data.size) {
            val b0 = data[i].toInt() and 0xFF
            val has1 = i + 1 < data.size
            val has2 = i + 2 < data.size
            val b1 = if (has1) data[i + 1].toInt() and 0xFF else 0
            val b2 = if (has2) data[i + 2].toInt() and 0xFF else 0
            val triple = (b0 shl 16) or (b1 shl 8) or b2
            sb.append(B64_CHARS[(triple shr 18) and 0x3F])
            sb.append(B64_CHARS[(triple shr 12) and 0x3F])
            sb.append(if (has1) B64_CHARS[(triple shr 6) and 0x3F] else '=')
            sb.append(if (has2) B64_CHARS[triple and 0x3F] else '=')
            i += 3
        }
        return sb.toString()
    }

    private fun loadCMapFromObj(objNum: Int, objMap: Map<Int, PdfObj>): FontCMap? {
        val obj = objMap[objNum] ?: return null
        val raw = obj.streamBytes ?: return null
        val dec = decodeStream(raw, obj.dict) ?: return null
        val text = String(dec, StandardCharsets.ISO_8859_1)
        return parseCMap(text)
    }

    private fun parseDifferencesEncoding(dict: String, objMap: Map<Int, PdfObj>): Map<Int, String> {
        var encDict = dict
        val encRef = Regex("""/Encoding\s+(\d+)\s+\d+\s+R""").find(dict)?.groupValues?.get(1)?.toIntOrNull()
        if (encRef != null) {
            encDict = objMap[encRef]?.dict ?: return emptyMap()
        }
        val diffMatch = Regex("""/Differences\s*\[(.*?)]""", setOf(RegexOption.DOT_MATCHES_ALL)).find(encDict)
            ?: return emptyMap()
        val map = HashMap<Int, String>()
        var currentCode = 0
        val tokenRegex = Regex("""(\d+)|/([^\s/\[\]()<>]+)""")
        for (m in tokenRegex.findAll(diffMatch.groupValues[1])) {
            val num = m.groupValues[1]
            val name = m.groupValues[2]
            if (num.isNotEmpty()) {
                currentCode = num.toIntOrNull() ?: currentCode
            } else if (name.isNotEmpty()) {
                val mapped = ADOBE_GLYPH_MAP[name] ?: decodeUniGlyphName(name)
                if (mapped != null) map[currentCode] = mapped
                currentCode++
            }
        }
        return map
    }

    private fun decodeUniGlyphName(name: String): String? {
        if (name.startsWith("uni") && name.length >= 7 && (name.length - 3) % 4 == 0) {
            val sb = StringBuilder()
            var i = 3
            while (i + 4 <= name.length) {
                val cp = name.substring(i, i + 4).toIntOrNull(16) ?: return null
                sb.append(cp.toChar())
                i += 4
            }
            return sb.toString()
        }
        if (name.startsWith("u") && name.length in 5..7) {
            val cp = name.substring(1).toIntOrNull(16) ?: return null
            if (cp in 0x20..0xFFFF) return cp.toChar().toString()
        }
        return null
    }

    private fun parseCMap(cmapText: String): FontCMap {
        val fc = FontCMap()
        var minLen = 8
        var maxLen = 1

        // 1. codespacerange
        val csRegex = Regex("""begincodespacerange(.*?)endcodespacerange""", setOf(RegexOption.DOT_MATCHES_ALL))
        val pairRegex = Regex("""<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>""")
        for (m in csRegex.findAll(cmapText)) {
            for (pm in pairRegex.findAll(m.groupValues[1])) {
                val sHex = pm.groupValues[1]
                val eHex = pm.groupValues[2]
                val s = sHex.toIntOrNull(16) ?: continue
                val e = eHex.toIntOrNull(16) ?: continue
                val bLen = (sHex.length + 1) / 2
                fc.ranges.add(CodeRange(s, e, bLen))
                if (bLen < minLen) minLen = bLen
                if (bLen > maxLen) maxLen = bLen
            }
        }

        // 2. beginbfchar .. endbfchar
        val bfCharRegex = Regex("""beginbfchar(.*?)endbfchar""", setOf(RegexOption.DOT_MATCHES_ALL))
        for (m in bfCharRegex.findAll(cmapText)) {
            for (pm in pairRegex.findAll(m.groupValues[1])) {
                val srcHex = pm.groupValues[1]
                val dstHex = pm.groupValues[2]
                val key = srcHex.toIntOrNull(16) ?: continue
                val bLen = (srcHex.length + 1) / 2
                if (bLen < minLen) minLen = bLen
                if (bLen > maxLen) maxLen = bLen
                fc.map[key] = decodeHexToUnicode(dstHex)
            }
        }

        // 3. beginbfrange .. endbfrange
        val bfRangeRegex = Regex("""beginbfrange(.*?)endbfrange""", setOf(RegexOption.DOT_MATCHES_ALL))
        val rangeDirectRegex = Regex("""<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>""")
        val rangeArrayRegex = Regex("""<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[(.*?)]""", setOf(RegexOption.DOT_MATCHES_ALL))
        val hexTokenRegex = Regex("""<([0-9A-Fa-f]+)>""")

        for (m in bfRangeRegex.findAll(cmapText)) {
            val block = m.groupValues[1]
            // Handle array ranges first so they aren't partially consumed
            for (am in rangeArrayRegex.findAll(block)) {
                val startHex = am.groupValues[1]
                val start = startHex.toIntOrNull(16) ?: continue
                val bLen = (startHex.length + 1) / 2
                if (bLen < minLen) minLen = bLen
                if (bLen > maxLen) maxLen = bLen
                var offset = 0
                for (hm in hexTokenRegex.findAll(am.groupValues[3])) {
                    fc.map[start + offset] = decodeHexToUnicode(hm.groupValues[1])
                    offset++
                }
            }
            val blockNoArrays = rangeArrayRegex.replace(block, "")
            for (rm in rangeDirectRegex.findAll(blockNoArrays)) {
                val startHex = rm.groupValues[1]
                val endHex = rm.groupValues[2]
                val dstHex = rm.groupValues[3]
                val start = startHex.toIntOrNull(16) ?: continue
                val end = endHex.toIntOrNull(16) ?: continue
                val dstStart = dstHex.toLongOrNull(16) ?: continue
                if (end < start || end - start > 5000) continue
                val bLen = (startHex.length + 1) / 2
                if (bLen < minLen) minLen = bLen
                if (bLen > maxLen) maxLen = bLen
                for (i in 0..(end - start)) {
                    val code = start + i
                    val target = dstStart + i
                    fc.map[code] = if (dstHex.length <= 4) {
                        target.toInt().toChar().toString()
                    } else {
                        val padded = target.toString(16).padStart(dstHex.length, '0')
                        decodeHexToUnicode(padded)
                    }
                }
            }
        }

        fc.minLen = if (minLen <= maxLen) minLen else 1
        fc.maxLen = maxLen
        return fc
    }

    private fun decodeHexToUnicode(hex: String): String {
        val clean = if (hex.length % 2 == 1) "0$hex" else hex
        val bytes = ByteArray(clean.length / 2) { i ->
            clean.substring(i * 2, i * 2 + 2).toInt(16).toByte()
        }
        return if (bytes.size >= 2) {
            String(bytes, Charset.forName("UTF-16BE"))
        } else {
            String(bytes, StandardCharsets.ISO_8859_1)
        }
    }

    private fun collectOrderedPages(objMap: Map<Int, PdfObj>): List<PdfObj> {
        val ordered = ArrayList<PdfObj>()
        val visited = HashSet<Int>()

        fun walk(objNum: Int) {
            if (!visited.add(objNum)) return
            val obj = objMap[objNum] ?: return
            val isPage = Regex("""/Type\s*/Page(?!s)\b""").containsMatchIn(obj.dict)
            if (isPage) {
                ordered.add(obj)
                return
            }
            val kidsMatch = Regex("""/Kids\s*\[([^\]]+)]""").find(obj.dict) ?: return
            for (km in Regex("""(\d+)\s+\d+\s+R""").findAll(kidsMatch.groupValues[1])) {
                val kidNum = km.groupValues[1].toIntOrNull() ?: continue
                walk(kidNum)
            }
        }

        // Start from /Catalog -> /Pages
        val catalog = objMap.values.firstOrNull { Regex("""/Type\s*/Catalog\b""").containsMatchIn(it.dict) }
        val pagesRoot = catalog?.dict?.let {
            Regex("""/Pages\s+(\d+)\s+\d+\s+R""").find(it)?.groupValues?.get(1)?.toIntOrNull()
        }
        if (pagesRoot != null) {
            walk(pagesRoot)
        }
        if (ordered.isEmpty()) {
            // Fallback: sort /Type /Page objects by objNum
            for (obj in objMap.values.sortedBy { it.num }) {
                if (Regex("""/Type\s*/Page(?!s)\b""").containsMatchIn(obj.dict)) {
                    ordered.add(obj)
                }
            }
        }
        return ordered
    }

    private fun resolveResourceSubDict(
        startObjNum: Int,
        subKey: String,
        objMap: Map<Int, PdfObj>,
        fontCache: Map<Int, FontInfo>
    ): Map<String, FontInfo> {
        val result = HashMap<String, FontInfo>()
        var curNum: Int? = startObjNum
        val visited = HashSet<Int>()

        while (curNum != null && visited.add(curNum)) {
            val obj = objMap[curNum] ?: break
            val resDict = extractResourcesDict(obj.dict, objMap)
            if (resDict != null) {
                val subDict = extractSubDict(resDict, subKey, objMap)
                if (subDict != null) {
                    for (m in Regex("""/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R""").findAll(subDict)) {
                        val localName = m.groupValues[1]
                        val refNum = m.groupValues[2].toIntOrNull() ?: continue
                        if (!result.containsKey(localName)) {
                            val fi = fontCache[refNum]
                                ?: objMap[refNum]?.let { buildFontInfo(refNum, it.dict, objMap) }
                            if (fi != null) result[localName] = fi
                        }
                    }
                }
            }
            curNum = Regex("""/Parent\s+(\d+)\s+\d+\s+R""").find(obj.dict)?.groupValues?.get(1)?.toIntOrNull()
        }
        return result
    }

    private fun resolveXObjectDict(startObjNum: Int, objMap: Map<Int, PdfObj>): Map<String, Int> {
        val result = HashMap<String, Int>()
        val obj = objMap[startObjNum] ?: return result
        val resDict = extractResourcesDict(obj.dict, objMap) ?: return result
        val xoDict = extractSubDict(resDict, "XObject", objMap) ?: return result
        for (m in Regex("""/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R""").findAll(xoDict)) {
            val refNum = m.groupValues[2].toIntOrNull() ?: continue
            result[m.groupValues[1]] = refNum
        }
        return result
    }

    private fun extractResourcesDict(dict: String, objMap: Map<Int, PdfObj>): String? {
        val refMatch = Regex("""/Resources\s+(\d+)\s+\d+\s+R""").find(dict)
        if (refMatch != null) {
            val refNum = refMatch.groupValues[1].toIntOrNull() ?: return null
            return objMap[refNum]?.dict
        }
        val inlineIdx = dict.indexOf("/Resources")
        if (inlineIdx < 0) return null
        val start = dict.indexOf("<<", inlineIdx)
        if (start < 0) return null
        return extractBalancedDict(dict, start)
    }

    private fun extractSubDict(resDict: String, key: String, objMap: Map<Int, PdfObj>): String? {
        val refMatch = Regex("""/$key\s+(\d+)\s+\d+\s+R""").find(resDict)
        if (refMatch != null) {
            val refNum = refMatch.groupValues[1].toIntOrNull() ?: return null
            return objMap[refNum]?.dict
        }
        val keyIdx = resDict.indexOf("/$key")
        if (keyIdx < 0) return null
        val start = resDict.indexOf("<<", keyIdx)
        if (start < 0) return null
        // Verify nothing between /$key and << except whitespace
        val between = resDict.substring(keyIdx + key.length + 1, start).trim()
        if (between.isNotEmpty()) return null
        return extractBalancedDict(resDict, start)
    }

    private fun extractBalancedDict(s: String, start: Int): String? {
        var depth = 0
        var i = start
        while (i + 1 < s.length) {
            if (s[i] == '<' && s[i + 1] == '<') {
                depth++
                i += 2
                continue
            }
            if (s[i] == '>' && s[i + 1] == '>') {
                depth--
                i += 2
                if (depth == 0) return s.substring(start, i)
                continue
            }
            i++
        }
        return null
    }

    private fun resolvePageContents(pageDict: String, objMap: Map<Int, PdfObj>): List<ByteArray> {
        val refs = ArrayList<Int>()
        val arrMatch = Regex("""/Contents\s*\[([^\]]+)]""").find(pageDict)
        if (arrMatch != null) {
            for (m in Regex("""(\d+)\s+\d+\s+R""").findAll(arrMatch.groupValues[1])) {
                m.groupValues[1].toIntOrNull()?.let { refs.add(it) }
            }
        } else {
            Regex("""/Contents\s+(\d+)\s+\d+\s+R""").find(pageDict)?.groupValues?.get(1)?.toIntOrNull()
                ?.let { refs.add(it) }
        }
        val out = ArrayList<ByteArray>()
        for (ref in refs) {
            val obj = objMap[ref] ?: continue
            val raw = obj.streamBytes ?: continue
            decodeStream(raw, obj.dict)?.let { out.add(it) }
        }
        return out
    }

    private fun parseContentStream(
        content: String,
        fonts: Map<String, FontInfo>,
        xObjects: Map<String, Int>,
        objMap: Map<Int, PdfObj>,
        fontCache: Map<Int, FontInfo>,
        depth: Int
    ): String {
        if (depth > 4) return ""
        val sb = StringBuilder()
        var i = 0
        val n = content.length
        var activeFont: FontInfo? = null
        var lastName: String? = null
        val mcStack = ArrayDeque<Boolean>()
        var pendingActualText = false
        var lastY: Double? = null
        var curY = 0.0
        var curFontSize = 12.0

        val numStack = ArrayList<Double>()
        var pendingBytes: ByteArray? = null
        var pendingArray: MutableList<Any>? = null // ByteArray or Double

        while (i < n) {
            val ch = content[i]
            when {
                ch.isWhitespace() -> i++
                ch == '%' -> {
                    while (i < n && content[i] != '\n' && content[i] != '\r') i++
                }
                ch == '/' -> {
                    val start = i + 1
                    var j = start
                    while (j < n && !content[j].isWhitespace() && content[j] !in "/<>[](){}%") j++
                    lastName = content.substring(start, j)
                    i = j
                }
                ch == '<' && i + 1 < n && content[i + 1] == '<' -> {
                    val dictStr = extractBalancedDict(content, i)
                    if (dictStr != null) {
                        // Support /ActualText inside marked content (/Span <</ActualText <FEFF...>>> BDC ... EMC)
                        val atHex = Regex("""/ActualText\s*<([0-9A-Fa-f\s]+)>""").find(dictStr)?.groupValues?.get(1)
                        val atLit = Regex("""/ActualText\s*\(([^)]*)\)""").find(dictStr)?.groupValues?.get(1)
                        if (atHex != null) {
                            val cleanHex = atHex.replace(Regex("\\s+"), "")
                            val bytes = hexToBytes(cleanHex)
                            val decoded = if (bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()) {
                                String(bytes, 2, bytes.size - 2, Charset.forName("UTF-16BE"))
                            } else {
                                String(bytes, StandardCharsets.UTF_8)
                            }
                            if (decoded.isNotEmpty()) {
                                sb.append(decoded)
                                pendingActualText = true
                            }
                        } else if (atLit != null) {
                            val (litBytes, _) = readLiteralBytes("($atLit)", 0)
                            val decoded = if (litBytes.size >= 2 && litBytes[0] == 0xFE.toByte() && litBytes[1] == 0xFF.toByte()) {
                                String(litBytes, 2, litBytes.size - 2, Charset.forName("UTF-16BE"))
                            } else {
                                String(litBytes, StandardCharsets.ISO_8859_1)
                            }
                            if (decoded.isNotEmpty()) {
                                sb.append(decoded)
                                pendingActualText = true
                            }
                        }
                        i += dictStr.length
                    } else {
                        i += 2
                    }
                }
                ch == '(' -> {
                    val (rawBytes, next) = readLiteralBytes(content, i)
                    if (pendingArray != null) pendingArray.add(rawBytes)
                    else pendingBytes = rawBytes
                    i = next
                }
                ch == '<' -> {
                    val close = content.indexOf('>', i + 1)
                    if (close >= 0) {
                        val hex = content.substring(i + 1, close).replace(Regex("\\s+"), "")
                        val rawBytes = hexToBytes(hex)
                        if (pendingArray != null) pendingArray.add(rawBytes)
                        else pendingBytes = rawBytes
                        i = close + 1
                    } else i++
                }
                ch == '[' -> {
                    pendingArray = ArrayList()
                    i++
                }
                ch == ']' -> {
                    i++
                }
                ch.isDigit() || ch == '-' || ch == '+' || ch == '.' -> {
                    val start = i
                    i++
                    while (i < n && (content[i].isDigit() || content[i] == '.')) i++
                    val num = content.substring(start, i).toDoubleOrNull()
                    if (num != null) {
                        if (pendingArray != null) pendingArray.add(num)
                        else numStack.add(num)
                    }
                }
                ch.isLetter() || ch == '*' || ch == '\'' || ch == '"' -> {
                    val start = i
                    i++
                    while (i < n && (content[i].isLetterOrDigit() || content[i] == '*')) i++
                    val op = content.substring(start, i)
                    val inActualText = mcStack.any { it }
                    when (op) {
                        "BDC" -> {
                            mcStack.addLast(pendingActualText)
                            pendingActualText = false
                            numStack.clear()
                        }
                        "BMC" -> {
                            mcStack.addLast(false)
                            pendingActualText = false
                            numStack.clear()
                        }
                        "EMC" -> {
                            if (mcStack.isNotEmpty()) mcStack.removeLast()
                            pendingActualText = false
                            numStack.clear()
                        }
                        "BT" -> {
                            lastY = null
                            numStack.clear()
                        }
                        "ET" -> {
                            if (sb.isNotEmpty() && !sb.endsWith('\n')) sb.append('\n')
                            pendingBytes = null
                            pendingArray = null
                            mcStack.clear()
                            pendingActualText = false
                            numStack.clear()
                        }
                        "Tf" -> {
                            if (lastName != null) {
                                activeFont = fonts[lastName]
                            }
                            if (numStack.isNotEmpty()) {
                                curFontSize = kotlin.math.abs(numStack.last()).coerceAtLeast(1.0)
                            }
                            numStack.clear()
                        }
                        "Tj" -> {
                            if (!inActualText && pendingBytes != null) {
                                sb.append(decodeWithFont(pendingBytes, activeFont))
                            }
                            pendingBytes = null
                            numStack.clear()
                        }
                        "TJ" -> {
                            if (!inActualText && pendingArray != null) {
                                for (item in pendingArray) {
                                    when (item) {
                                        is ByteArray -> sb.append(decodeWithFont(item, activeFont))
                                        is Double -> {
                                            // Only insert space for real word gaps (avoid splitting Gujarati matras!)
                                            if (item < -190.0 && sb.isNotEmpty() && !sb.endsWith(' ') && !sb.endsWith('\n')) {
                                                sb.append(' ')
                                            }
                                        }
                                    }
                                }
                            }
                            pendingArray = null
                            pendingBytes = null
                            numStack.clear()
                        }
                        "'", "\"" -> {
                            if (sb.isNotEmpty() && !sb.endsWith('\n')) sb.append('\n')
                            if (!inActualText && pendingBytes != null) {
                                sb.append(decodeWithFont(pendingBytes, activeFont))
                            }
                            pendingBytes = null
                            numStack.clear()
                        }
                        "T*" -> {
                            if (sb.isNotEmpty() && !sb.endsWith('\n')) sb.append('\n')
                            numStack.clear()
                        }
                        "Td", "TD" -> {
                            if (numStack.size >= 2) {
                                val tx = numStack[numStack.size - 2]
                                val ty = numStack[numStack.size - 1]
                                curY += ty
                                if (kotlin.math.abs(ty) > curFontSize * 0.45) {
                                    if (sb.isNotEmpty() && !sb.endsWith('\n')) sb.append('\n')
                                } else if (tx > curFontSize * 0.25 && sb.isNotEmpty() && !sb.endsWith(' ') && !sb.endsWith('\n')) {
                                    sb.append(' ')
                                }
                                lastY = curY
                            }
                            numStack.clear()
                        }
                        "Tm" -> {
                            if (numStack.size >= 6) {
                                val y = numStack[numStack.size - 1]
                                val prevY = lastY
                                if (prevY != null && kotlin.math.abs(y - prevY) > curFontSize * 0.45) {
                                    if (sb.isNotEmpty() && !sb.endsWith('\n')) sb.append('\n')
                                }
                                curY = y
                                lastY = y
                            }
                            numStack.clear()
                        }
                        "Do" -> {
                            val xoName = lastName
                            if (xoName != null && xObjects.containsKey(xoName)) {
                                val xoObj = objMap[xObjects[xoName]!!]
                                if (xoObj != null && xoObj.streamBytes != null &&
                                    (xoObj.dict.contains("/Subtype /Form") || xoObj.dict.contains("/Subtype/Form"))
                                ) {
                                    val dec = decodeStream(xoObj.streamBytes, xoObj.dict)
                                    if (dec != null) {
                                        val xoFonts = resolveResourceSubDict(xoObj.num, "Font", objMap, fontCache)
                                        val mergedFonts = if (xoFonts.isNotEmpty()) fonts + xoFonts else fonts
                                        val xoXObjs = resolveXObjectDict(xoObj.num, objMap)
                                        val inner = parseContentStream(
                                            String(dec, StandardCharsets.ISO_8859_1),
                                            mergedFonts,
                                            xoXObjs,
                                            objMap,
                                            fontCache,
                                            depth + 1
                                        )
                                        if (inner.isNotBlank()) sb.append(inner).append('\n')
                                    }
                                }
                            }
                            numStack.clear()
                        }
                        else -> {
                            pendingBytes = null
                            numStack.clear()
                        }
                    }
                }
                else -> i++
            }
        }
        return sb.toString()
    }

    private fun decodeWithFont(bytes: ByteArray, font: FontInfo?): String {
        if (bytes.isEmpty()) return ""
        if (font != null) return font.decodeBytes(bytes)
        // Fallback when no font was selected
        if (bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()) {
            return String(bytes, 2, bytes.size - 2, Charset.forName("UTF-16BE"))
        }
        val sb = StringBuilder()
        for (b in bytes) sb.append(winAnsiChar(b.toInt() and 0xFF))
        return sb.toString()
    }

    private fun readLiteralBytes(s: String, start: Int): Pair<ByteArray, Int> {
        val baos = ByteArrayOutputStream()
        var i = start + 1
        var depth = 1
        while (i < s.length && depth > 0) {
            val c = s[i]
            when {
                c == '\\' && i + 1 < s.length -> {
                    val next = s[i + 1]
                    when (next) {
                        'n' -> { baos.write('\n'.code); i += 2 }
                        'r' -> { baos.write('\r'.code); i += 2 }
                        't' -> { baos.write('\t'.code); i += 2 }
                        'b' -> { baos.write('\b'.code); i += 2 }
                        'f' -> { baos.write('\u000C'.code); i += 2 }
                        '(' -> { baos.write('('.code); i += 2 }
                        ')' -> { baos.write(')'.code); i += 2 }
                        '\\' -> { baos.write('\\'.code); i += 2 }
                        '\r' -> {
                            i += 2
                            if (i < s.length && s[i] == '\n') i++
                        }
                        '\n' -> i += 2
                        in '0'..'7' -> {
                            var oct = ""
                            var j = i + 1
                            while (j < s.length && oct.length < 3 && s[j] in '0'..'7') {
                                oct += s[j]
                                j++
                            }
                            baos.write(oct.toInt(8) and 0xFF)
                            i = j
                        }
                        else -> { baos.write(next.code and 0xFF); i += 2 }
                    }
                }
                c == '(' -> {
                    depth++
                    baos.write('('.code)
                    i++
                }
                c == ')' -> {
                    depth--
                    if (depth > 0) baos.write(')'.code)
                    i++
                }
                else -> {
                    baos.write(c.code and 0xFF)
                    i++
                }
            }
        }
        return Pair(baos.toByteArray(), i)
    }

    private fun hexToBytes(hex: String): ByteArray {
        if (hex.isEmpty()) return ByteArray(0)
        val padded = if (hex.length % 2 == 1) "${hex}0" else hex
        return ByteArray(padded.length / 2) { idx ->
            padded.substring(idx * 2, idx * 2 + 2).toIntOrNull(16)?.toByte() ?: 0
        }
    }

    private fun winAnsiChar(code: Int): String {
        return when (code) {
            0x80 -> "€"; 0x82 -> "‚"; 0x83 -> "ƒ"; 0x84 -> "„"; 0x85 -> "…"
            0x91 -> "‘"; 0x92 -> "’"; 0x93 -> "“"; 0x94 -> "”"; 0x95 -> "•"
            0x96 -> "–"; 0x97 -> "—"
            in 0x09..0x0D, in 0x20..0x7E, in 0xA0..0xFF -> code.toChar().toString()
            else -> ""
        }
    }

    private fun tryInflate(data: ByteArray): ByteArray? {
        for (nowrap in booleanArrayOf(false, true)) {
            try {
                val inflater = Inflater(nowrap)
                inflater.setInput(data)
                val baos = ByteArrayOutputStream()
                val buf = ByteArray(4096)
                while (!inflater.finished()) {
                    val count = inflater.inflate(buf)
                    if (count == 0) {
                        if (inflater.needsInput() || inflater.needsDictionary()) break
                    }
                    baos.write(buf, 0, count)
                    if (baos.size() > 10 * 1024 * 1024) break
                }
                inflater.end()
                if (baos.size() > 0) return baos.toByteArray()
            } catch (_: Exception) {
            }
        }
        return try {
            InflaterInputStream(ByteArrayInputStream(data)).use { it.readBytes() }
        } catch (_: Exception) {
            null
        }
    }

    private fun normalizeGujaratiText(input: String): String {
        return input
            .replace("\r\n", "\n")
            .replace("\r", "\n")
            .replace("\u0000", "")
            .replace("\uFEFF", "")
            .replace(Regex("[ \\t]+"), " ")
            // Rejoin stray spaces accidentally inserted before Gujarati vowel/combining signs
            .replace(Regex(" ([\\u0A81-\\u0A83\\u0ABC\\u0ABE-\\u0ACD\\u0AE2-\\u0AE3])"), "$1")
            // Rejoin stray spaces after virama (halant) inside conjuncts
            .replace(Regex("(\\u0ACD) ([\\u0A95-\\u0AB9\\u0AF9])"), "$1$2")
            .replace(Regex(" ?\\n ?"), "\n")
            .replace(Regex("\\n{3,}"), "\n\n")
            .replace(Regex("⟦/(pf_\\d+)⟧( *)⟦\\1⟧"), "$2")
            .trim()
    }

    private fun isLikelyGarbled(text: String): Boolean {
        val gujCombining = text.count { it in '\u0A81'..'\u0A83' || it in '\u0ABE'..'\u0ACD' }
        if (gujCombining < 4) return false
        // Count combining marks immediately preceded by whitespace, start-of-line, or ASCII digit/letter
        var orphanMarks = 0
        for (idx in text.indices) {
            val ch = text[idx]
            if (ch in '\u0A81'..'\u0A83' || ch in '\u0ABE'..'\u0ACD') {
                val prev = if (idx > 0) text[idx - 1] else ' '
                val prevIsGujConsonantOrMark = prev in '\u0A85'..'\u0AB9' || prev in '\u0ABE'..'\u0ACD' || prev == '\u0ABC'
                if (!prevIsGujConsonantOrMark) orphanMarks++
            }
        }
        return orphanMarks.toDouble() / gujCombining > 0.35
    }
}
