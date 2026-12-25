// src/shared/messages.ts
function e(e) {
	if (!e || typeof e != "object") return !1;
	let t = e.type;
	return t === "CGE_FETCH_IMAGE" || t === "CGE_PROBE_SVG" ? typeof e.url == "string" : t === "CGE_CAPTURE_VISIBLE" || t === "CGE_START_MANUAL" || t === "CGE_PING" || t === "CGE_GET_STATUS";
}
// src/shared/settings.ts
var t = Object.freeze({
	scale: 2,
	defaultFormat: "png",
	transparentBackground: !1,
	autoDetect: !0
});
// src/background.ts
function n(e) {
	if (!e) return !1;
	try {
		let t = new URL(e).hostname.toLowerCase();
		return t === "chatgpt.com" || t.endsWith(".chatgpt.com") || t === "chat.openai.com";
	} catch {
		return !1;
	}
}
async function r(e) {
	try {
		if (!chrome.scripting?.executeScript) return;
		await chrome.scripting.executeScript({
			target: { tabId: e },
			files: ["content.js"]
		});
	} catch {}
}
async function i() {
	try {
		let e = await chrome.tabs.query({});
		for (let t of e) t.id !== void 0 && n(t.url) && await r(t.id);
	} catch {}
}
chrome.runtime.onInstalled.addListener(() => {
	(async () => {
		try {
			let e = Object.keys(t), n = await chrome.storage.local.get(e), r = {};
			for (let i of e) n[i] === void 0 && (r[i] = t[i]);
			Object.keys(r).length > 0 && await chrome.storage.local.set(r);
		} catch {}
		await i();
	})();
}), chrome.runtime.onStartup.addListener(() => {
	i();
}), chrome.tabs.onUpdated.addListener((e, t, i) => {
	t.status === "complete" && n(i.url) && r(e);
});
function a(e) {
	let t = (e instanceof Error ? e.message : String(e ?? "")).replace(/^Error:\s*/i, "").trim();
	return /activeTab|<all_urls>|permission/i.test(t) ? {
		code: "permission",
		error: "Cattura schermo non consentita su questa scheda. Verifica i permessi dell’estensione e riprova."
	} : /active tab|not active|no tab/i.test(t) ? {
		code: "inactive",
		error: "La scheda non è attiva: porta in primo piano la scheda con il grafico e riprova."
	} : /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|quota/i.test(t) ? {
		code: "rate_limited",
		error: "Troppe catture ravvicinate: attendi un istante e riprova."
	} : {
		code: "failed",
		error: `Cattura schermo non riuscita${t ? `: ${t}` : "."}`
	};
}
async function o(e) {
	let t = e.tab;
	if (!t || t.id === void 0 || e.frameId !== 0) return {
		ok: !1,
		code: "failed",
		error: "Richiesta di cattura non valida."
	};
	if (!t.active) return {
		ok: !1,
		code: "inactive",
		error: "La scheda non è attiva: porta in primo piano la scheda con il grafico e riprova."
	};
	try {
		let e = await chrome.tabs.captureVisibleTab(t.windowId, { format: "png" });
		return e ? {
			ok: !0,
			dataUrl: e
		} : {
			ok: !1,
			code: "failed",
			error: "Il browser non ha restituito alcuna immagine."
		};
	} catch (e) {
		let t = a(e);
		return {
			ok: !1,
			code: t.code,
			error: t.error
		};
	}
}
chrome.runtime.onMessage.addListener((t, n, r) => n.id !== chrome.runtime.id || !e(t) ? !1 : t.type === "CGE_PING" ? (r({
	ok: !0,
	version: "2.3.2"
}), !1) : t.type === "CGE_CAPTURE_VISIBLE" ? (o(n).then(r), !0) : t.type === "CGE_FETCH_IMAGE" ? (u(t.url).then(r), !0) : t.type === "CGE_PROBE_SVG" && (m(t.url).then(r), !0));
var s = 3e7, c = 2e4;
function l(e) {
	let t = new Uint8Array(e), n = "", r = 32768;
	for (let e = 0; e < t.length; e += r) n += String.fromCharCode(...t.subarray(e, e + r));
	return btoa(n);
}
async function u(e) {
	let t;
	try {
		t = new URL(e);
	} catch {
		return {
			ok: !1,
			error: "URL immagine non valido."
		};
	}
	if (t.protocol !== "http:" && t.protocol !== "https:") return {
		ok: !1,
		error: "Protocollo immagine non supportato."
	};
	let n = new AbortController(), r = setTimeout(() => n.abort(), c);
	try {
		let e = await fetch(t.href, {
			credentials: "omit",
			cache: "force-cache",
			signal: n.signal
		});
		if (!e.ok) return {
			ok: !1,
			error: `Download immagine non riuscito (HTTP ${e.status}).`
		};
		let r = (e.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(), i = /\.svg(?:$|[?#])/i.test(t.pathname + t.search);
		if (!(!r || r.startsWith("image/") || r === "application/octet-stream" || r === "application/xml" || r === "text/xml" || i && r === "text/plain")) return {
			ok: !1,
			error: "La risorsa remota non è un’immagine o un SVG."
		};
		let a = await e.arrayBuffer();
		return a.byteLength === 0 ? {
			ok: !1,
			error: "La risorsa remota è vuota."
		} : a.byteLength > s ? {
			ok: !1,
			error: "La risorsa remota supera il limite di 30 MB."
		} : {
			ok: !0,
			dataUrl: `data:${r || (i ? "image/svg+xml" : "application/octet-stream")};base64,${l(a)}`
		};
	} catch (e) {
		let t = e instanceof Error && e.name === "AbortError" ? "timeout" : e instanceof Error ? e.message : "";
		return {
			ok: !1,
			error: `Impossibile scaricare l’immagine${t ? `: ${t}` : "."}`
		};
	} finally {
		clearTimeout(r);
	}
}
var d = 12e3, f = 4096;
function p(e) {
	let t = e.replace(/^\uFEFF/, "").trimStart();
	return /^<svg\b/i.test(t) || /^<(\?xml|!--|!doctype)/i.test(t) && /<svg\b/i.test(t);
}
async function m(e) {
	let t;
	try {
		t = new URL(e);
	} catch {
		return {
			ok: !1,
			error: "URL risorsa non valido."
		};
	}
	if (t.protocol !== "http:" && t.protocol !== "https:") return {
		ok: !1,
		error: "Protocollo risorsa non supportato."
	};
	let n = new AbortController(), r = setTimeout(() => n.abort(), d);
	try {
		let e = await fetch(t.href, {
			credentials: "omit",
			cache: "force-cache",
			signal: n.signal
		});
		if (!e.ok) return {
			ok: !0,
			isSvg: !1
		};
		let r = (e.headers.get("content-type") ?? "").toLowerCase();
		if (r.includes("svg")) return n.abort(), {
			ok: !0,
			isSvg: !0
		};
		if (r.startsWith("image/") && !r.includes("xml")) return n.abort(), {
			ok: !0,
			isSvg: !1
		};
		let i = e.body?.getReader();
		if (!i) return {
			ok: !0,
			isSvg: p((await e.text()).slice(0, f))
		};
		let a = [], o = 0;
		for (; o < f;) {
			let { done: e, value: t } = await i.read();
			if (e) break;
			if (!t) continue;
			let n = f - o, r = t.byteLength > n ? t.subarray(0, n) : t;
			a.push(r), o += r.byteLength;
		}
		try {
			await i.cancel();
		} catch {}
		let s = new Uint8Array(o), c = 0;
		for (let e of a) s.set(e, c), c += e.byteLength;
		return {
			ok: !0,
			isSvg: p(new TextDecoder("utf-8", { fatal: !1 }).decode(s))
		};
	} catch {
		return {
			ok: !1,
			error: "Impossibile analizzare la risorsa remota."
		};
	} finally {
		clearTimeout(r);
	}
}
i();
