// src/shared/messages.ts
function e(e) {
	if (!e || typeof e != "object") return !1;
	let t = e.type;
	return t === "CGE_CAPTURE_VISIBLE" || t === "CGE_START_MANUAL" || t === "CGE_PING" || t === "CGE_GET_STATUS";
}
// src/shared/settings.ts
var t = Object.freeze({
	scale: 2,
	defaultFormat: "png",
	transparentBackground: !1,
	autoDetect: !0
});
// src/background.ts
chrome.runtime.onInstalled.addListener(() => {
	(async () => {
		try {
			let e = Object.keys(t), n = await chrome.storage.local.get(e), r = {};
			for (let i of e) n[i] === void 0 && (r[i] = t[i]);
			Object.keys(r).length > 0 && await chrome.storage.local.set(r);
		} catch {}
	})();
});
function n(e) {
	let t = (e instanceof Error ? e.message : String(e ?? "")).replace(/^Error:\s*/i, "").trim();
	return /activeTab|<all_urls>|permission/i.test(t) ? {
		code: "permission",
		error: "Cattura schermo non consentita su questa scheda. Apri il popup dell’estensione cliccando la sua icona, poi riprova."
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
async function r(e) {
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
		let t = n(e);
		return {
			ok: !1,
			code: t.code,
			error: t.error
		};
	}
}
chrome.runtime.onMessage.addListener((t, n, i) => n.id !== chrome.runtime.id || !e(t) ? !1 : t.type === "CGE_PING" ? (i({
	ok: !0,
	version: "2.0.0"
}), !1) : t.type === "CGE_CAPTURE_VISIBLE" && (r(n).then(i), !0));
