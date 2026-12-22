/*
 * Spotify card logic, in C, running in the browser as WebAssembly.
 * C can't touch the page itself, so script.js lends it a few functions.
 *
 * Build:
 *   clang --target=wasm32 -O2 -fno-builtin -nostdlib -Wl,--no-entry -o spotify.wasm spotify.c
 */
#define IMPORT(name) __attribute__((import_module("env"), import_name(#name)))
#define EXPORT(name) __attribute__((export_name(#name)))

enum { CARD, ART, LABEL, TITLE, ARTIST, FILL, ELAPSED, DURATION }; /* same order as script.js */

IMPORT(set_text)     void set_text(int el, const char *text);
IMPORT(set_class)    void set_class(int el, const char *name);
IMPORT(set_link)     void set_link(const char *url);  /* "" removes it */
IMPORT(set_art)      void set_art(const char *url);   /* "" removes it */
IMPORT(set_progress) void set_progress(double fraction);
IMPORT(flicker)      void flicker(void);

#define INPUT_SIZE 16384
#define TEXT_SIZE  1024

static char input[INPUT_SIZE]; /* script.js writes the JSON here */

static struct {
    int    loaded, playing;
    double progress_ms, duration_ms, fetched_at;
    char   title[TEXT_SIZE];
} track;

/* ---------- strings (there is no libc in here) ---------- */

static int str_eq(const char *a, const char *b) {
    while (*a && *a == *b) { a++; b++; }
    return *a == *b;
}

static void str_copy(char *dst, const char *src, int size) {
    int i = 0;
    for (; i < size - 1 && src[i]; i++) dst[i] = src[i];
    dst[i] = '\0';
}

/* 83000 -> "1:23" */
static void format_time(double ms, char *out) {
    int total = (int)(ms / 1000), min = total / 60, sec = total % 60;
    char digits[12];
    int n = 0;
    do { digits[n++] = '0' + min % 10; min /= 10; } while (min);
    while (n) *out++ = digits[--n];
    *out++ = ':';
    *out++ = '0' + sec / 10;
    *out++ = '0' + sec % 10;
    *out = '\0';
}

/* ---------- a tiny JSON reader, for one flat object ---------- */

static const char *skip_space(const char *p) {
    while (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t') p++;
    return p;
}

static int read_hex4(const char *p) {
    int value = 0;
    for (int i = 0; i < 4; i++) {
        char c = p[i];
        int d = c >= '0' && c <= '9' ? c - '0'
              : c >= 'a' && c <= 'f' ? c - 'a' + 10
              : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
        if (d < 0) return -1;
        value = value * 16 + d;
    }
    return value;
}

static int put_utf8(char *out, int c) {
    if (c < 0x80)    { out[0] = c; return 1; }
    if (c < 0x800)   { out[0] = 0xC0 | c >> 6; out[1] = 0x80 | (c & 63); return 2; }
    if (c < 0x10000) { out[0] = 0xE0 | c >> 12; out[1] = 0x80 | (c >> 6 & 63);
                       out[2] = 0x80 | (c & 63); return 3; }
    out[0] = 0xF0 | c >> 18;       out[1] = 0x80 | (c >> 12 & 63);
    out[2] = 0x80 | (c >> 6 & 63); out[3] = 0x80 | (c & 63);
    return 4;
}

/* p is just after the opening quote. Returns just after the closing one, or 0. */
static const char *read_string(const char *p, char *out, int size) {
    int n = 0;
    while (*p != '"') {
        char buf[4];
        int len = 1;
        if (!*p) return 0;
        if (*p != '\\') {
            buf[0] = *p++;
        } else {
            char c = p[1];
            if (!c) return 0;
            p += 2;
            if (c == 'u') {
                int code = read_hex4(p);
                if (code < 0) return 0;
                p += 4;
                if (code >= 0xD800 && code < 0xDC00 && p[0] == '\\' && p[1] == 'u') {
                    int low = read_hex4(p + 2);
                    if (low >= 0xDC00 && low < 0xE000) {
                        code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
                        p += 6;
                    }
                }
                len = put_utf8(buf, code);
            } else {
                buf[0] = c == 'n' || c == 't' || c == 'r' || c == 'b' || c == 'f' ? ' ' : c;
            }
        }
        if (n + len < size)
            for (int i = 0; i < len; i++) out[n++] = buf[i];
    }
    out[n] = '\0';
    return p + 1;
}

/* Copies the value for key into out. Returns 0 if it's missing, null or malformed. */
static int json_get(const char *key, char *out, int size) {
    char name[32];
    const char *p = skip_space(input);
    out[0] = '\0';
    if (*p++ != '{') return 0;

    for (;;) {
        p = skip_space(p);
        if (*p++ != '"' || !(p = read_string(p, name, sizeof name))) return 0;
        p = skip_space(p);
        if (*p++ != ':') return 0;
        p = skip_space(p);

        int is_string = *p == '"';
        if (is_string) {
            if (!(p = read_string(p + 1, out, size))) return 0;
        } else {
            int n = 0;
            for (; *p && *p != ',' && *p != '}' && *p != ' '; p++)
                if (n < size - 1) out[n++] = *p;
            out[n] = '\0';
        }
        if (str_eq(name, key)) {
            if (is_string || !str_eq(out, "null")) return 1;
            out[0] = '\0';
            return 0;
        }
        out[0] = '\0';
        p = skip_space(p);
        if (*p++ != ',') return 0;
    }
}

static double json_number(const char *key) {
    char text[32];
    double value = 0;
    if (!json_get(key, text, sizeof text)) return 0;
    for (char *p = text; *p >= '0' && *p <= '9'; p++) value = value * 10 + (*p - '0');
    return value;
}

/* ---------- the card ---------- */

static void show_message(const char *message) {
    track.loaded = 0;
    set_class(CARD, "spotify-card is-empty");
    set_link("");
    set_text(LABEL, "Spotify");
    set_text(TITLE, message);
    set_text(ARTIST, "");
}

EXPORT(input_buffer) char *input_buffer(void) { return input; }
EXPORT(input_size)   int   input_size(void)   { return INPUT_SIZE; }

EXPORT(show_error) void show_error(void) { show_message("Spotify unavailable"); }

/* Runs once a second */
EXPORT(tick) void tick(double now) {
    char text[16];
    if (!track.loaded) return;
    double ms = track.progress_ms + (track.playing ? now - track.fetched_at : 0);
    if (ms > track.duration_ms) ms = track.duration_ms;
    if (ms < 0) ms = 0;
    format_time(ms, text);
    set_text(ELAPSED, text);
    set_progress(track.duration_ms > 0 ? ms / track.duration_ms : 0);
}

/* Runs when script.js has put a new response in the input buffer */
EXPORT(update) void update(double now) {
    static char title[TEXT_SIZE], text[TEXT_SIZE];

    if (!json_get("title", title, sizeof title)) {
        show_message("Not playing anything right now");
        return;
    }
    int is_new = !track.loaded || !str_eq(track.title, title);

    json_get("playing", text, sizeof text);
    track.playing     = str_eq(text, "true");
    track.progress_ms = json_number("progressMs");
    track.duration_ms = json_number("durationMs");
    track.fetched_at  = now;
    track.loaded      = 1;
    str_copy(track.title, title, sizeof track.title);

    set_class(CARD, track.playing ? "spotify-card is-playing" : "spotify-card");
    set_text(LABEL, track.playing ? "Now playing" : "Paused");
    set_text(TITLE, title);
    json_get("artist", text, sizeof text);   set_text(ARTIST, text);
    json_get("url", text, sizeof text);      set_link(text);
    json_get("albumArt", text, sizeof text); set_art(text);
    format_time(track.duration_ms, text);    set_text(DURATION, text);
    if (is_new) flicker();
    tick(now);
}
