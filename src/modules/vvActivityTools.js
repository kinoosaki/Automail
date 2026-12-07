void (function(){
	const COLLAPSED_KEY = "hohCollapsedReplies";
	const MAX_COLLAPSED_STORED = 500;

	const loadCollapsedMap = function(){
		try{
			const raw = localStorage.getItem(COLLAPSED_KEY);
			const parsed = raw ? JSON.parse(raw) : [];
			return Array.isArray(parsed) ? parsed : []
		}
		catch(e){
			return []
		}
	};

	const getStoredCollapseState = function(replyId){
		if(!replyId){
			return undefined
		}
		const list = loadCollapsedMap();
		const entry = list.find(x => x && x.id === replyId);
		return entry ? Boolean(entry.collapsed) : undefined
	};

	const setStoredCollapseState = function(replyId,collapsed){
		if(!replyId){
			return
		}
		let list = loadCollapsedMap().filter(x => x && x.id !== replyId);
		list.push({id: replyId, collapsed: Boolean(collapsed)});
		if(list.length > MAX_COLLAPSED_STORED){
			list = list.slice(list.length - MAX_COLLAPSED_STORED)
		}
		try{
			localStorage.setItem(COLLAPSED_KEY,JSON.stringify(list))
		}
		catch(e){
			// ignore storage errors
		}
	};

	const indexActivityAndReplyIds = function(){
		if(!useScripts.vvCollapseReplies && !useScripts.vvReplyTo && !useScripts.vvDirectReplyLinks && !useScripts.vvScrollToReply){
			return
		}
		document.querySelectorAll(".activity-entry:not([data-hoh-activity-id])").forEach(activity => {
			const props = vvShared.getVueProps(activity);
			if(props && props.id){
				activity.dataset.hohActivityId = String(props.id)
			}
		});
		document.querySelectorAll(".reply:not([data-hoh-reply-id])").forEach(reply => {
			const props = vvShared.getVueProps(reply);
			if(props && props.id){
				reply.dataset.hohReplyId = String(props.id)
			}
		})
	};

	const processCollapsibleReplies = function(){
		if(!useScripts.vvCollapseReplies){
			return
		}
		const replies = document.querySelectorAll(".activity-replies .reply:not([data-hoh-collapse]):not(.preview)");
		replies.forEach(reply => {
			const header = reply.querySelector(".header");
			const markdown = reply.querySelector(".reply-markdown");
			if(!header || !markdown){
				return
			}
			const replyId = vvShared.getActivityOrReplyId(reply);
			reply.dataset.hohCollapse = "true";

			const toggleBtn = create("div","hohReplyCollapse",false);
			toggleBtn.title = translate("$vv_toggleReplyTooltip");
			const contentWrap = create("div","hohReplyContent",false);
			contentWrap.appendChild(header);
			contentWrap.appendChild(markdown);
			reply.prepend(toggleBtn);
			reply.appendChild(contentWrap);

			let collapsed = false;
			if(useScripts.vvRememberCollapsed){
				const saved = getStoredCollapseState(replyId);
				if(saved !== undefined){
					collapsed = saved
				}
			}
			reply.setAttribute("data-hoh-collapsed",String(collapsed));

			toggleBtn.addEventListener("click",() => {
				const next = reply.getAttribute("data-hoh-collapsed") !== "true";
				reply.setAttribute("data-hoh-collapsed",String(next));
				if(useScripts.vvRememberCollapsed){
					setStoredCollapseState(replyId,next)
				}
			})
		})
	};

	const createLinkSvg = function(){
		if(svgAssets2 && svgAssets2.link){
			return svgAssets2.link.cloneNode(true)
		}
		return svgShape("svg",{viewBox: "0 0 24 24", width: "13", height: "13", fill: "currentColor"},[
			{element: "path", attributes: {d: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"}}
		])
	};

	const scrollToReplyId = function(replyId){
		if(!replyId){
			return false
		}
		const reply = document.querySelector('.reply[data-hoh-reply-id="' + replyId + '"]');
		if(!reply){
			return false
		}
		const nav = document.querySelector(".nav");
		const navHeight = nav ? nav.getBoundingClientRect().height : 60;
		reply.style.scrollMarginTop = (navHeight + 12) + "px";
		reply.scrollIntoView({behavior: "smooth", block: "start"});
		reply.classList.add("hohReplyHighlightPulse");
		setTimeout(() => {
			reply.classList.remove("hohReplyHighlightPulse")
		},2000);
		return true
	};

	const processDirectReplyLinks = function(){
		if(!useScripts.vvDirectReplyLinks){
			return
		}
		const replies = document.querySelectorAll(".activity-entry .reply[data-hoh-reply-id]:not(.preview)");
		replies.forEach(reply => {
			if(reply.querySelector(".hohReplyDirectLink")){
				return
			}
			const replyId = vvShared.getActivityOrReplyId(reply);
			const activity = reply.closest(".activity-entry");
			const activityId = vvShared.getActivityOrReplyId(activity);
			const actions = reply.querySelector(".actions");
			if(!replyId || !activityId || !actions){
				return
			}
			const anchor = create("a","hohReplyDirectLink",false);
			anchor.href = "/activity/" + activityId + "?hoh-reply-id=" + replyId;
			anchor.title = translate("$vv_directReplyLinkTooltip");
			anchor.appendChild(createLinkSvg());
			anchor.addEventListener("click",event => {
				if(event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1){
					return
				}
				if(location.pathname === "/activity/" + activityId){
					event.preventDefault();
					history.replaceState({},"",anchor.href);
					scrollToReplyId(replyId);
					return
				}
				try{
					document.getElementById("app").__vue__._router.push(anchor.pathname + anchor.search);
					event.preventDefault()
				}
				catch(e){
					// fallback to normal navigation
				}
			});
			const likesAction = actions.querySelector(".action.likes");
			if(likesAction){
				actions.insertBefore(anchor,likesAction)
			}
			else{
				actions.prepend(anchor)
			}
		})
	};

	let lastScrolledKey = "";
	let scrollPollTimer = null;

	const handleScrollToReplyFromUrl = function(){
		if(!useScripts.vvScrollToReply){
			return
		}
		const params = new URLSearchParams(location.search);
		const rawId = params.get("hoh-reply-id") || params.get("void-reply-id");
		const replyId = rawId ? parseInt(rawId,10) : 0;
		if(!replyId){
			clearInterval(scrollPollTimer);
			scrollPollTimer = null;
			lastScrolledKey = "";
			return
		}
		const targetPath = location.pathname;
		const key = targetPath + ":" + replyId;
		if(lastScrolledKey === key){
			return
		}
		lastScrolledKey = key;
		clearInterval(scrollPollTimer);
		let attempts = 0;
		scrollPollTimer = setInterval(() => {
			attempts++;
			if(location.pathname !== targetPath || scrollToReplyId(replyId) || attempts >= 80){
				clearInterval(scrollPollTimer);
				scrollPollTimer = null
			}
		},75)
	};

	const processTimestampTooltips = function(){
		if(!useScripts.vvTimestampTooltips){
			return
		}
		document.querySelectorAll(".activity-entry time[datetime][title]:not([data-hoh-ts-bound])").forEach(timeEl => {
			timeEl.dataset.hohTsBound = "true";
			const dt = timeEl.getAttribute("datetime");
			const parsed = dt ? new Date(dt) : null;
			if(!parsed || isNaN(parsed.getTime())){
				return
			}
			const formatted = vvShared.time.format(parsed);
			timeEl.removeAttribute("title");
			vvShared.registerTooltip(timeEl,formatted,false)
		})
	};

	const quotePopup = vvShared.createHoverPopup("hohReplyToPopup");
	let selectionDebouncer = null;

	const bindReplyToSelection = function(){
		document.addEventListener("selectionchange",() => {
			if(!useScripts.vvReplyTo){
				return
			}
			clearTimeout(selectionDebouncer);
			const selection = window.getSelection();
			if(!selection || selection.rangeCount === 0){
				quotePopup.hideNow();
				return
			}
			const range = selection.getRangeAt(0);
			if(range.collapsed || !selection.toString().trim()){
				quotePopup.hideNow();
				return
			}
			selectionDebouncer = setTimeout(() => {
				if(!useScripts.vvReplyTo){
					return
				}
				const sel = window.getSelection();
				if(!sel || sel.rangeCount === 0){
					return
				}
				const r = sel.getRangeAt(0);
				const text = sel.toString().trim();
				if(r.collapsed || !text){
					return
				}
				const anchorNode = r.commonAncestorContainer.nodeType === 1
					? r.commonAncestorContainer
					: r.commonAncestorContainer.parentElement;
				const markdown = anchorNode && anchorNode.closest ? anchorNode.closest(".markdown") : null;
				if(!markdown || (!markdown.closest(".reply") && !markdown.closest(".activity-entry"))){
					return
				}
				const btn = create("button",["button","hohButton","hohReplyToBtn"],translate("$vv_replyToButton"));
				btn.type = "button";
				btn.onmousedown = function(ev){
					ev.preventDefault();
					ev.stopPropagation()
				};
				btn.onclick = function(ev){
					ev.preventDefault();
					ev.stopPropagation();
					const replyEl = markdown.closest(".reply");
					const activityEl = markdown.closest(".activity-entry");
					const activityId = vvShared.getActivityOrReplyId(activityEl);
					const replyId = replyEl ? vvShared.getActivityOrReplyId(replyEl) : null;
					if(!activityId){
						return
					}
					const ref = replyId ? (activityId + "/" + replyId) : String(activityId);
					const snippet = '<blockquote href="' + ref + '">' + text + "</blockquote>";
					if(navigator.clipboard && navigator.clipboard.writeText){
						navigator.clipboard.writeText(snippet).then(() => {
							quotePopup.setContent(translate("$vv_replyToCopied"));
							setTimeout(() => quotePopup.hideNow(),900)
						}).catch(() => {
							vvShared.toast.error(translate("$vv_clipboardError"))
						})
					}
				};
				quotePopup.setContent(btn);
				quotePopup.show();
				quotePopup.positionAtRect(r.getBoundingClientRect())
			},140)
		})
	};

	const processBlockquoteLinks = function(){
		if(!useScripts.vvReplyTo){
			return
		}
		document.querySelectorAll("blockquote[href]:not(.hohQuoteBound)").forEach(bq => {
			if(!bq.closest(".reply") && !bq.closest(".activity-entry")){
				return
			}
			const ref = bq.getAttribute("href") || "";
			const parts = ref.split("/");
			const activityId = parseInt(parts[0],10);
			const replyId = parts.length > 1 ? parseInt(parts[1],10) : null;
			if(!activityId || (parts.length > 1 && !replyId)){
				return
			}
			bq.classList.add("hohQuoteBound");
			const containingActivity = bq.closest(".activity-entry");
			const containingId = vvShared.getActivityOrReplyId(containingActivity);

			if(containingId && containingId === activityId){
				bq.classList.add("hohQuoteClickable");
				bq.addEventListener("click",() => {
					const nav = document.querySelector(".nav");
					const navHeight = nav ? nav.getBoundingClientRect().height : 60;
					if(replyId){
						scrollToReplyId(replyId)
					}
					else if(location.pathname.indexOf("/activity/") === 0){
						window.scrollTo({top: 0, behavior: "smooth"})
					}
					else if(containingActivity){
						containingActivity.style.scrollMarginTop = (navHeight + 12) + "px";
						containingActivity.scrollIntoView({behavior: "smooth", block: "start"})
					}
				})
			}
			else{
				const href = replyId
					? ("/activity/" + activityId + "?hoh-reply-id=" + replyId)
					: ("/activity/" + activityId);
				vvShared.registerTooltip(bq,() => {
					const link = create("a",false,translate("$vv_directReplyLinkLabel"));
					link.href = href;
					link.style.color = "rgb(var(--color-blue))";
					link.onclick = function(ev){
						if(ev.ctrlKey || ev.metaKey || ev.shiftKey){
							return
						}
						try{
							document.getElementById("app").__vue__._router.push(href);
							return false
						}
						catch(e){
							return true
						}
					};
					return link
				},true)
			}
		})
	};

	const getReplyUsername = function(reply){
		const nameEl = reply.querySelector(".header a.name") || reply.querySelector("a.name");
		return nameEl ? nameEl.textContent.trim() : ""
	};

	const findReplyEditor = function(activity){
		const selectors = [
			".activity-reply textarea",
			".reply-editor textarea",
			".reply-wrap textarea",
			".markdown-editor + .input textarea"
		];
		for(let i=0;i<selectors.length;i++){
			const areas = Array.from(activity.querySelectorAll(selectors[i])).filter(area => area.getClientRects().length);
			if(areas.length){
				return areas[areas.length - 1]
			}
		}
		const areas = Array.from(activity.querySelectorAll("textarea")).filter(area => area.getClientRects().length);
		if(areas.length){
			return areas[areas.length - 1]
		}
		const visibleEditors = Array.from(document.querySelectorAll(".activity-reply textarea, .reply-editor textarea, .reply-wrap textarea, .markdown-editor + .input textarea")).filter(area => area.getClientRects().length);
		return visibleEditors.length === 1 ? visibleEditors[0] : null
	};

	const insertMention = function(textarea,username){
		const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : textarea.value.length;
		const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : textarea.value.length;
		const before = textarea.value.slice(0,start);
		const after = textarea.value.slice(end);
		const prefix = before && !/\s$/.test(before) ? " " : "";
		const text = prefix + "@" + username + " ";
		textarea.value = before + text + after;
		const cursor = start + text.length;
		textarea.selectionStart = cursor;
		textarea.selectionEnd = cursor;
		textarea.focus();
		textarea.dispatchEvent(new Event("input",{bubbles: true}))
	};

	const mentionReplyAuthor = function(reply){
		const username = getReplyUsername(reply);
		if(!username){
			return
		}
		const activity = reply.closest(".activity-entry");
		if(!activity){
			return
		}
		const editor = findReplyEditor(activity);
		if(editor){
			insertMention(editor,username)
		}
		else{
			vvShared.toast.warning(translate("$vv_mentionNoEditor"))
		}
	};

	const processReplyMentionButtons = function(){
		if(!useScripts.vvReplyMention){
			document.querySelectorAll(".hohReplyMention").forEach(button => button.remove());
			return
		}
		document.querySelectorAll(".activity-entry .reply:not(.preview)").forEach(reply => {
			if(reply.querySelector(".hohReplyMention")){
				return
			}
			const actions = reply.querySelector(".actions");
			if(!actions || !getReplyUsername(reply)){
				return
			}
			const button = create("span","hohReplyMention","@");
			button.title = translate("$vv_mentionUserTooltip");
			button.setAttribute("role","button");
			button.tabIndex = 0;
			const activate = function(event){
				event.preventDefault();
				event.stopPropagation();
				mentionReplyAuthor(reply)
			};
			button.onclick = activate;
			button.onkeydown = function(event){
				if(event.key === "Enter" || event.key === " "){
					activate(event)
				}
			};
			const directLink = actions.querySelector(".hohReplyDirectLink");
			const likesAction = actions.querySelector(".action.likes");
			if(directLink){
				actions.insertBefore(button,directLink)
			}
			else if(likesAction){
				actions.insertBefore(button,likesAction)
			}
			else{
				actions.prepend(button)
			}
		})
	};

	const runAllActivityPasses = function(){
		indexActivityAndReplyIds();
		processCollapsibleReplies();
		processDirectReplyLinks();
		processReplyMentionButtons();
		processTimestampTooltips();
		processBlockquoteLinks()
	};

	exportModule({
		id: "vvCollapseReplies",
		description: "$vvCollapseReplies_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true,
		urlMatch: function(){
			return true
		},
		code: function(){
			setTimeout(runAllActivityPasses,200)
		},
		css: `
.activity-replies .reply[data-hoh-collapse]{
	display: flex;
	align-items: stretch;
	position: relative;
}
.hohReplyCollapse{
	width: 9px;
	box-sizing: border-box;
	padding: 0 3px;
	background-color: rgba(var(--color-text), .08);
	background-clip: content-box;
	flex-shrink: 0;
	cursor: pointer;
	border-radius: 3px;
	margin-right: 8px;
	transition: background-color .15s ease;
}
.hohReplyCollapse:hover{
	background-color: rgba(var(--color-blue), .55);
}
.hohReplyContent{
	flex: 1 1 auto;
	min-width: 0;
}
.reply[data-hoh-collapsed="true"] .reply-markdown{
	display: none;
}
.reply[data-hoh-collapsed="true"] .hohReplyCollapse{
	background-color: rgba(var(--color-blue), .35);
}
.reply[data-hoh-collapsed="true"] .header{
	opacity: .65;
}
`
	});

	exportModule({
		id: "vvRememberCollapsed",
		description: "$vvRememberCollapsed_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvReplyTo",
		description: "$vvReplyTo_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true,
		css: `
.hohQuoteClickable{
	cursor: pointer;
}
.hohReplyToPopup{
	padding: 4px 8px;
	font-size: 1.2rem;
}
.hohReplyToBtn{
	margin: 0 !important;
	padding: 4px 10px !important;
	font-size: 1.2rem !important;
}
`
	});

	exportModule({
		id: "vvDirectReplyLinks",
		description: "$vvDirectReplyLinks_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true,
		css: `
.hohReplyDirectLink{
	display: inline-flex;
	align-items: center;
	margin-right: 10px;
	color: rgb(var(--color-text-lighter));
	opacity: .65;
	transition: opacity .15s ease, color .15s ease;
}
.reply:hover .hohReplyDirectLink,
.hohReplyDirectLink:hover{
	opacity: 1;
	color: rgb(var(--color-blue));
}
`
	});

	exportModule({
		id: "vvReplyMention",
		description: "$vvReplyMention_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true,
		css: `
.hohReplyMention{
	display: inline-flex;
	align-items: center;
	justify-content: center;
	margin-right: 10px;
	color: rgb(var(--color-text-lighter));
	opacity: .65;
	cursor: pointer;
	font-size: 1.3rem;
	font-weight: 700;
	line-height: 1;
	transition: opacity .15s ease, color .15s ease;
}
.reply:hover .hohReplyMention,
.hohReplyMention:hover{
	opacity: 1;
	color: rgb(var(--color-blue));
}
`
	});

	exportModule({
		id: "vvScrollToReply",
		description: "$vvScrollToReply_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true,
		urlMatch: function(url){
			return /^https:\/\/anilist\.co\/activity\/\d+/.test(url)
		},
		code: function(){
			handleScrollToReplyFromUrl()
		}
	});

	exportModule({
		id: "vvTimestampTooltips",
		description: "$vvTimestampTooltips_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	bindReplyToSelection();
	vvShared.registerDomPass(runAllActivityPasses);

	const boostReplyButtons = function(){
		indexActivityAndReplyIds();
		processDirectReplyLinks();
		processReplyMentionButtons()
	};
	boostReplyButtons();
	let boostTicks = 0;
	const boostTimer = setInterval(() => {
		boostReplyButtons();
		boostTicks++;
		if(boostTicks >= 20){
			clearInterval(boostTimer)
		}
	},500);

	if(/^\/activity\/\d+/.test(location.pathname)){
		handleScrollToReplyFromUrl()
	}
})();
