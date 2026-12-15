# Ollama Proxy — облачные модели через локальное приложение

Инференс выполняется удалённо. Gateway вызывает только настроенный loopback Ollama /api/tags и /api/chat без API-ключа облака. Авторизация и тарификация происходят средствами приложения Ollama. Proxy не является обходом ограничений тарифа. Сначала проверить отдельную облачную модель через официальный CLI.

## Windows

```powershell
ollama --version
ollama signin
ollama pull gpt-oss:120b-cloud
ollama list
ollama run gpt-oss:120b-cloud "What is 2 + 2? Return only one digit."
```

Команда run отправляет синтетическое задание в облако и может расходовать кредиты. Если она не проходит, исправить учётную запись/тариф Ollama; Gateway не может отменить ограничение.

В существующем ai-secrets.local.json сохранить ключи и изменить/добавить значения (строки):
```json
{
  "AI_GATEWAY_OLLAMA_LOCAL_ENABLED": "false",
  "AI_GATEWAY_OLLAMA_LOCAL_ATTESTED": "false",
  "AI_GATEWAY_OLLAMA_CLOUD_ENABLED": "false",
  "AI_GATEWAY_OLLAMA_PROXY_ENABLED": "true",
  "AI_GATEWAY_OLLAMA_PROXY_MODELS": "gpt-oss:120b-cloud",
  "AI_GATEWAY_OLLAMA_PROXY_PUBLIC_ANALYSIS_ENABLED": "false",
  "AI_GATEWAY_OLLAMA_PROXY_PUBLIC_SHA256": "",
  "AI_GATEWAY_LIVE_CHECK": "true"
}
```

Точные идентификаторы из локального ollama list, например deepseek-v4.1-flash:cloud, nemotron-3-ultra:cloud. Не путать с именами прямого облачного API. Регистрировать только нужные облачные теги; не скачивать локальные веса крупных моделей. CLI:

```powershell
node gui/server/aiLiveCheck.mjs --list ollama-proxy
node gui/server/aiLiveCheck.mjs --live ollama-proxy gpt-oss:120b-cloud
```

--list больше не требует LIVE_CHECK=true. --live требует отдельного разрешения и использует только синтетический арифметический промпт. LOCAL_ONLY на Ollama блокируется при активном proxy; для возврата к LOCAL_ONLY выключить proxy и проверить локальность Ollama независимо.

## Научный анализ через Proxy (опционально)

В GUI после перезапуска и обновления каталога видно отдельное подключение ollama-proxy. Для стандартного анализа заведомо открытых данных необходимо включить AI_GATEWAY_OLLAMA_PROXY_PUBLIC_ANALYSIS_ENABLED=true, подготовить доказательный пакет, выбрать модель и группы, нажать «Выполнить научный анализ». Отдельный флажок согласия и регистрация хеша не требуются; факт ручного запуска фиксируется в архиве как sourceApproval=operator_launch. Для долговременного ISAP сохраняются исходные требования: точный sourceSha256 в AI_GATEWAY_OLLAMA_PROXY_PUBLIC_SHA256, явное согласие, проверка при запуске и возобновлении задания. Хеши целостности проверяются в обоих режимах. Ответственность за классификацию несёт оператор. Не передавать конфиденциальные, ограниченные, служебные или непроверенные результаты. Научные данные отправляются только выбранным облачным моделям и только при ручном запуске; никакого fallback. Запись архива маркируется PUBLIC, cloud, externalConsent и sourceApproval. Публичный Worker не изменён. Финансовые лимиты провайдера не контролируются Gateway; глобальные лимиты запросов/выходных токенов действуют, но не гарантируют денежный бюджет.
