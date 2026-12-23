import {experimentById} from "../../gui/src/experimentCatalog.js";

// Keep file references, publication status and other catalogue fields out of model requests.
export function articleContext(experiment) {
 const {article,objective}=experimentById(experiment);
 return {articleAuthors:article.authors,articleTitle:article.title,objective};
}

export function articleLines(experiment) {
 const {articleAuthors,articleTitle,objective}=articleContext(experiment);
 return ["Авторы статьи — "+articleAuthors,"Название статьи — "+articleTitle,"Цель исследования — "+objective];
}

export function researchIntroduction(experiment,task) {
 const [authors,title,objective]=articleLines(experiment);
 return [authors,title,"## 1. Цель экспериментального исследования",objective,"Задача эксперимента — "+task];
}
