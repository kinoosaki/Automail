const vvShared = (function(){
	const domPasses = [];
	let observerStarted = false;
	let passScheduled = false;
	let isRunningPasses = false;
	let pendingPass = false;
	let scheduleDomPasses;

	const runDomPasses = function(){
		passScheduled = false;
		isRunningPasses = true;
		try{
			for(let i = 0; i < domPasses.length; i++){
				try{
					domPasses[i]()
				}
				catch(err){
					console.error("[KinoList VV]",err)
				}
			}
		}
		finally{
			isRunningPasses = false;
			if(pendingPass){
				pendingPass = false;
				scheduleDomPasses()
			}
		}
	};

	scheduleDomPasses = function(){
		if(isRunningPasses){
			pendingPass = true;
			return
		}
		if(passScheduled){
			return
		}
		passScheduled = true;
		setTimeout(runDomPasses,120)
	};

	const startObserver = function(){
		if(observerStarted){
			return
		}
		const root = document.body;
		if(!root){
			setTimeout(startObserver,150);
			return
		}
		observerStarted = true;
		const observer = new MutationObserver(() => {
			scheduleDomPasses()
		});
		observer.observe(root,{childList: true, subtree: true});
		setInterval(() => {
			if(!document.hidden){
				scheduleDomPasses()
			}
		},3000);
		scheduleDomPasses()
	};

	const registerDomPass = function(fn){
		if(typeof fn === "function"){
			domPasses.push(fn);
			startObserver();
			scheduleDomPasses()
		}
	};

	const getVueProps = function(el){
		if(!el || !el.__vue__ || !el.__vue__.$props){
			return null
		}
		return el.__vue__.$props
	};

	const getActivityOrReplyId = function(el){
		if(!el){
			return null
		}
		if(el.dataset && el.dataset.hohActivityId){
			return parseInt(el.dataset.hohActivityId,10)
		}
		if(el.dataset && el.dataset.hohReplyId){
			return parseInt(el.dataset.hohReplyId,10)
		}
		const props = getVueProps(el);
		if(props && props.id){
			return Number(props.id)
		}
		return null
	};

	const getToastContainer = function(){
		let container = document.querySelector(".hohToastContainer");
		if(!container && document.body){
			container = create("div","hohToastContainer",false,document.body)
		}
		return container
	};

	const showToast = function(message,type,durationMs){
		if(!useScripts.vvToastEnabled){
			return
		}
		const container = getToastContainer();
		if(!container){
			return
		}
		const toast = create("div",["hohToast","hohToast-" + (type || "info")],String(message || ""),container);
		toast.onclick = function(){
			toast.remove()
		};
		setTimeout(() => {
			if(toast.parentNode){
				toast.remove()
			}
		},durationMs || 4000)
	};

	const toast = {
		info: function(msg){
			showToast(msg,"info",3500)
		},
		success: function(msg){
			showToast(msg,"success",3500)
		},
		warning: function(msg){
			showToast(msg,"warning",4500)
		},
		error: function(msg){
			showToast(msg,"error",5500)
		}
	};

	const createHoverPopup = function(extraClass){
		let el = null;
		let hideTimer = null;
		let showTimer = null;
		let locked = false;
		let scheduleHide;

		const ensureEl = function(){
			if(!el && document.body){
				el = create("div",["hohHoverPopup","hohHoverPopupHidden",extraClass].filter(Boolean),false,document.body);
				el.addEventListener("mouseenter",() => {
					locked = true;
					clearTimeout(hideTimer)
				});
				el.addEventListener("mouseleave",() => {
					locked = false;
					scheduleHide(180)
				})
			}
			return el
		};

		scheduleHide = function(delay){
			clearTimeout(showTimer);
			clearTimeout(hideTimer);
			hideTimer = setTimeout(() => {
				if(!locked && el){
					el.classList.add("hohHoverPopupHidden")
				}
			},delay === undefined ? 200 : delay)
		};

		const positionAtRect = function(rect){
			const box = ensureEl();
			if(!box || !rect){
				return
			}
			const scrollX = window.scrollX || window.pageXOffset || 0;
			const scrollY = window.scrollY || window.pageYOffset || 0;
			const vw = document.documentElement.clientWidth;
			const vh = document.documentElement.clientHeight;
			const boxRect = box.getBoundingClientRect();
			const width = boxRect.width || 300;
			const height = boxRect.height || 180;

			let left = rect.left + scrollX;
			if(rect.left + width > vw - 16){
				left = Math.max(scrollX + 12, scrollX + vw - width - 16)
			}
			let top = rect.bottom + scrollY + 6;
			if(rect.bottom + height + 12 > vh && rect.top - height - 6 > 8){
				top = rect.top + scrollY - height - 6
			}
			box.style.left = Math.max(8,left) + "px";
			box.style.top = Math.max(8,top) + "px"
		};

		const positionAtAnchor = function(anchor){
			if(!anchor || !anchor.isConnected){
				return
			}
			positionAtRect(anchor.getBoundingClientRect())
		};

		const show = function(){
			const box = ensureEl();
			if(box){
				clearTimeout(hideTimer);
				box.classList.remove("hohHoverPopupHidden")
			}
		};

		const hideNow = function(){
			clearTimeout(showTimer);
			clearTimeout(hideTimer);
			locked = false;
			if(el){
				el.classList.add("hohHoverPopupHidden")
			}
		};

		const hideOnViewportChange = function(){
			hideNow()
		};
		document.addEventListener("scroll",function(event){
			if(el && event.target && event.target.nodeType && el.contains(event.target)){
				return
			}
			hideNow()
		},true);
		window.addEventListener("resize",hideOnViewportChange);
		window.addEventListener("blur",hideOnViewportChange);
		document.addEventListener("visibilitychange",function(){
			if(document.hidden){
				hideNow()
			}
		});

		const bindAnchor = function(anchor,onShow,delayMs){
			if(!anchor || anchor.dataset.hohPopupBound){
				return
			}
			anchor.dataset.hohPopupBound = "true";
			anchor.addEventListener("mouseenter",() => {
				clearTimeout(hideTimer);
				clearTimeout(showTimer);
				showTimer = setTimeout(() => {
					onShow(anchor)
				},delayMs === undefined ? 250 : delayMs)
			});
			anchor.addEventListener("mouseleave",() => {
				scheduleHide(200)
			})
		};

		return {
			get element(){
				return ensureEl()
			},
			setContent: function(nodeOrText){
				const box = ensureEl();
				if(!box){
					return
				}
				box.textContent = "";
				if(typeof nodeOrText === "string"){
					box.textContent = nodeOrText
				}
				else if(nodeOrText){
					box.appendChild(nodeOrText)
				}
			},
			positionAtAnchor,
			positionAtRect,
			show,
			hideNow,
			scheduleHide,
			bindAnchor
		}
	};

	const sharedTooltip = createHoverPopup("hohStaticTooltip");

	const registerTooltip = function(anchor,contentOrFn,interactive){
		if(!anchor || anchor.dataset.hohTooltipBound){
			return
		}
		anchor.dataset.hohTooltipBound = "true";
		anchor.addEventListener("mouseenter",() => {
			const content = typeof contentOrFn === "function" ? contentOrFn() : contentOrFn;
			sharedTooltip.setContent(content);
			sharedTooltip.show();
			sharedTooltip.positionAtAnchor(anchor)
		});
		anchor.addEventListener("mouseleave",() => {
			sharedTooltip.scheduleHide(interactive ? 220 : 80)
		})
	};

	const defaultColorRgb = {
		gray: "103, 123, 148",
		blue: "61, 180, 242",
		purple: "192, 99, 255",
		green: "76, 202, 81",
		orange: "239, 136, 26",
		red: "225, 51, 51",
		pink: "252, 157, 214"
	};

	const hexToRgb = function(hex){
		if(typeof hex !== "string"){
			return null
		}
		const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
		if(!m){
			return null
		}
		const r = parseInt(m[1].slice(0,2),16);
		const g = parseInt(m[1].slice(2,4),16);
		const b = parseInt(m[1].slice(4,6),16);
		return r + ", " + g + ", " + b
	};

	const normalizeProfileColor = function(color){
		if(!color){
			return defaultColorRgb.blue
		}
		const lower = String(color).trim().toLowerCase();
		if(defaultColorRgb[lower]){
			return defaultColorRgb[lower]
		}
		if(/^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(lower)){
			return lower
		}
		const rgbMatch = lower.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,[\d.\s]+)?\)$/);
		if(rgbMatch){
			return rgbMatch[1] + ", " + rgbMatch[2] + ", " + rgbMatch[3]
		}
		return hexToRgb(lower) || defaultColorRgb.blue
	};

	const imageFormats = ["png","jpg","jpeg","gif","webp"];

	const pad2 = function(value){
		return String(value).padStart(2,"0")
	};

	const formatDateTime = function(value){
		const d = value instanceof Date ? value : new Date(value);
		if(!d || isNaN(d.getTime())){
			return ""
		}
		const day = pad2(d.getDate());
		const month = pad2(d.getMonth() + 1);
		const year = d.getFullYear();
		let formattedDate = "";
		switch(useScripts.vvDateFormat){
			case "mm/dd/yyyy":
				formattedDate = month + "/" + day + "/" + year;
				break;
			case "yyyy-mm-dd":
				formattedDate = year + "-" + month + "-" + day;
				break;
			case "dd.mm.yyyy":
				formattedDate = day + "." + month + "." + year;
				break;
			default:
				formattedDate = day + "/" + month + "/" + year
		}
		let hour = d.getHours();
		let period = "";
		if(useScripts.vvUse12Hour){
			period = hour >= 12 ? " PM" : " AM";
			hour = hour % 12 || 12
		}
		const formattedTime = pad2(hour) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()) + period;
		return formattedDate + " " + formattedTime
	};

	return {
		registerDomPass,
		scheduleDomPasses,
		getVueProps,
		getActivityOrReplyId,
		toast,
		createHoverPopup,
		registerTooltip,
		color: {
			defaultColorRgb,
			hexToRgb,
			normalizeProfileColor
		},
		time: {
			format: formatDateTime
		},
		imageFormats
	}
})();

exportModule({
	id: "vvToastEnabled",
	description: "$vvToastEnabled_description",
	isDefault: true,
	importance: 0,
	categories: ["Script"],
	isNew: true,
	visible: true,
	css: `
.hohToastContainer{
	position: fixed;
	left: 18px;
	bottom: 18px;
	z-index: 10000;
	display: flex;
	flex-direction: column;
	pointer-events: none;
	max-width: 340px;
}
.hohToast{
	pointer-events: auto;
	cursor: pointer;
	margin-top: 8px;
	padding: 10px 14px;
	border-radius: 5px;
	font-size: 1.3rem;
	font-weight: 500;
	background: rgb(var(--color-foreground));
	color: rgb(var(--color-text));
	border-left: 4px solid rgb(var(--color-blue));
	box-shadow: 0 4px 16px rgba(var(--color-shadow), .35);
}
.hohToast-success{
	border-left-color: rgb(var(--color-green));
}
.hohToast-warning{
	border-left-color: rgb(var(--color-orange, 247, 154, 99));
}
.hohToast-error{
	border-left-color: rgb(var(--color-red));
}
`
});

exportModule({
	id: "vvDateFormat",
	description: "$vvDateFormat_description",
	type: "select",
	values: ["dd/mm/yyyy","mm/dd/yyyy","yyyy-mm-dd","dd.mm.yyyy"],
	isDefault: "dd/mm/yyyy",
	importance: 0,
	categories: ["Script"],
	isNew: true,
	visible: true
});

exportModule({
	id: "vvUse12Hour",
	description: "$vvUse12Hour_description",
	isDefault: false,
	importance: 0,
	categories: ["Script"],
	isNew: true,
	visible: true
});
