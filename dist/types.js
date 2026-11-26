const SENSITIVE_HTTP_HEADERS = new Set([
    'authorization',
    'proxy-authorization',
    'cookie',
    'set-cookie',
    'x-api-key',
    'x-auth-token',
]);
export function redactRawHttpHeaders(rawText) {
    const crlfSplit = rawText.indexOf('\r\n\r\n');
    const lfSplit = rawText.indexOf('\n\n');
    let headerEnd = -1;
    let delimiter = '\r\n\r\n';
    let lineBreak = '\r\n';
    if (crlfSplit !== -1 && (lfSplit === -1 || crlfSplit <= lfSplit)) {
        headerEnd = crlfSplit;
        delimiter = '\r\n\r\n';
        lineBreak = '\r\n';
    }
    else if (lfSplit !== -1) {
        headerEnd = lfSplit;
        delimiter = '\n\n';
        lineBreak = '\n';
    }
    const headerBlock = headerEnd === -1 ? rawText : rawText.slice(0, headerEnd);
    const bodyBlock = headerEnd === -1 ? '' : rawText.slice(headerEnd + delimiter.length);
    const lines = headerBlock.split(/\r?\n/);
    const redactedSet = new Set();
    const sanitizedLines = lines.map((line, index) => {
        if (index === 0)
            return line;
        const colonIdx = line.indexOf(':');
        if (colonIdx <= 0)
            return line;
        const headerName = line.slice(0, colonIdx).trim();
        if (SENSITIVE_HTTP_HEADERS.has(headerName.toLowerCase())) {
            redactedSet.add(headerName);
            return `${headerName}: [REDACTED]`;
        }
        return line;
    });
    const rebuiltHeader = sanitizedLines.join(lineBreak);
    const rebuilt = headerEnd === -1 ? rebuiltHeader : `${rebuiltHeader}${delimiter}${bodyBlock}`;
    return {
        text: rebuilt,
        redactedHeaders: [...redactedSet],
    };
}
export function decodeAndSanitizeHttpRaw(base64Raw, maxBytes, redactHeaders) {
    if (!base64Raw)
        return undefined;
    const fullBuffer = Buffer.from(base64Raw, 'base64');
    const byteLength = fullBuffer.byteLength;
    const truncated = byteLength > maxBytes;
    const sliceBuffer = truncated ? fullBuffer.subarray(0, maxBytes) : fullBuffer;
    const decodedUtf8 = sliceBuffer.toString('utf8');
    if (!redactHeaders) {
        return {
            text: decodedUtf8,
            byteLength,
            truncated,
            redactedHeaders: [],
        };
    }
    const sanitized = redactRawHttpHeaders(decodedUtf8);
    return {
        text: sanitized.text,
        byteLength,
        truncated,
        redactedHeaders: sanitized.redactedHeaders,
    };
}
//# sourceMappingURL=types.js.map