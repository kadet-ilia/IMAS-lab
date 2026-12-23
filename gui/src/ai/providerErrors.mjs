export const providerErrors={
 GEMINI_KEY_INVALID:"Google отклонил API-ключ Gemini. Проверьте GEMINI_API_KEY в локальном файле или введите новый ключ AI Studio.",
 GEMINI_KEY_RESTRICTED:"Ограничения ключа Google не разрешают этот запрос. Проверьте разрешённые API и адреса в проекте.",
 GEMINI_API_DISABLED:"В проекте Google отключён Generative Language API. Проверьте настройки проекта ключа.",
 GEMINI_LOCATION_UNSUPPORTED:"Google сообщил, что Gemini API недоступен для текущего местоположения.",
 GEMINI_PRECONDITION:"Google не разрешил запрос при текущих настройках проекта. Проверьте доступность API и условия тарифа.",
 PROVIDER_INVALID_REQUEST:"Провайдер отклонил параметры запроса. Проверьте тип ключа и поддержку выбранной модели.",
 PROVIDER_TEMPORARY_FAILURE:"Сервис временно недоступен. Повторите запрос позже.",
 PROVIDER_RATE_LIMIT:"Достигнут лимит запросов провайдера. Проверьте квоту или повторите позже.",
 PROVIDER_FAILED:"Провайдер вернул ошибку. Проверьте доступность API и настройки сервиса.",
 PROVIDER_AUTH_FAILED:"API-ключ провайдера отклонён."
};
export function catalogError(id,code){
 if(code==="PROVIDER_AUTH_FAILED"&&id==="zai")return "Z.AI отклонил ключ (HTTP 401). Проверьте полный ключ стандартного API Z.AI. Если ID и секрет выданы отдельно, используйте ID.secret или раздельный ввод. HTTP 401 каталога не подтверждает доступ к генерации.";
 return providerErrors[code];
}
