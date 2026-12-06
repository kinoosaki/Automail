exportModule({
	id: "unicodifier",
	description: "$module_unicodifier_description",
	extendedDescription: "$module_unicodifier_extendedDescription",
	isDefault: true,
	importance: 0,
	categories: ["Feeds","Forum"],
	visible: true
})

setInterval(function(){
	if(!useScripts.unicodifier){
		return
	}
	Array.from(document.querySelectorAll(".activity-edit textarea.el-textarea__inner,.editor textarea.el-textarea__inner")).forEach(editor => {
		if(editor.value){
			const sanitized = emojiSanitize(editor.value);
			if(sanitized !== editor.value){
				editor.value = sanitized;
				editor.dispatchEvent(new Event("input",{bubbles: false}))
			}
		}
	})
},2000)
