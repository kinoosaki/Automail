exportModule({
	id: "rangeSetter",
	description: "$rangeSetter_description",
	extendedDescription: "$rangeSetter_extendedDescription",
	isDefault: true,
	importance: 0,
	categories: ["Media","Lists","Login"],
	visible: true,
	css: `
.input-wrap .form.progress{
	position: relative;
}
.hohRangeSetter{
	width: 15px;
	height: 15px;
	position: absolute;
	right: -20px;
	top: 37.5px;
	background: rgb(var(--color-blue));
	border-radius: 2px;
	cursor: pointer;
}
`
})

if(useScripts.rangeSetter && useScripts.accessToken){
	setInterval(function(){
		let inputPlace = document.querySelector(".input-wrap .form.progress");
		if(inputPlace){
			if(inputPlace.querySelector(".hohRangeSetter")){
				return
			}
			let rangeSetter = create("div","hohRangeSetter",false,inputPlace);
			rangeSetter.title = "Click to set lower part of activity range";
			rangeSetter.style.display = "none";
			let realInput = inputPlace.querySelector("input");
			if(!realInput){
				return
			}
			let seriesID = null;//we need to gather this quickly!
			let possibleDirectMatch = document.URL.match(/\/(anime|manga)\/(\d+)/);
			if(possibleDirectMatch){
				seriesID = parseInt(possibleDirectMatch[2])
			}
			else{
				let secondPosition = inputPlace.parentNode.parentNode.parentNode.querySelector(".cover img");
				if(secondPosition && secondPosition.src.match(/cover\/.*\/[a-z]?[a-z]?(\d+)-/)){
					seriesID = parseInt(secondPosition.src.match(/cover\/.*\/[a-z]?[a-z]?(\d+)-/)[1]);
				}
				else{//oh no! pray the query is fast enough
					let titleEl = inputPlace.parentNode.parentNode.parentNode.querySelector(".title");
					let title = titleEl ? titleEl.innerText : "";
					if(title){
						generalAPIcall(
							"query($search:String){Media(search:$search){id}}",
							{search: title},
							function(data){
								if(!data || !data.data || !data.data.Media){
									return
								}
								seriesID = data.data.Media.id
							}
						)
					}
				}
			}
			let changer = function(){
				if(!seriesID){
					return//too late!
				}
				if(!realInput.value){
					return
				}
				realInput.onclick = null;
				// Query the controls again here in case Vue re-rendered them after setup.
				const decreaseBtn = inputPlace.querySelector(".el-input-number__decrease");
				const increaseBtn = inputPlace.querySelector(".el-input-number__increase");
				if(decreaseBtn){
					decreaseBtn.onclick = null
				}
				if(increaseBtn){
					increaseBtn.onclick = null
				}
				rangeSetter.style.display = "block";
			}
			realInput.oninput = function(){
				changer()
			};
			const decreaseBtn = inputPlace.querySelector(".el-input-number__decrease");
			const increaseBtn = inputPlace.querySelector(".el-input-number__increase");
			if(decreaseBtn){
				decreaseBtn.onclick = function(){
					changer()
				}
			}
			if(increaseBtn){
				increaseBtn.onclick = function(){
					changer()
				}
			}
			rangeSetter.onclick = function(){
				rangeSetter.onclick = null;
				authAPIcall(
					`mutation{
						SaveMediaListEntry(
							mediaId: ${seriesID},
							progress: ${parseInt(realInput.value)}
						){id}
					}`,
					{},
					data => {
						if(!data){
							rangeSetter.innerText = svgAssets.cross;
							rangeSetter.classList.add("spinnerError");
							rangeSetter.title = "Setting activity range failed"
						}
						else{
							rangeSetter.innerText = svgAssets.check;
							rangeSetter.classList.add("spinnerDone")
						}
					}
				);
				rangeSetter.innerText = "…";
				rangeSetter.style.background = "none";
				rangeSetter.style.cursor = "unset"
			}
		}
	},1000)
}
