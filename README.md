# Postagens do Poker QXB

Publica no Instagram [@pokerqxb](https://www.instagram.com/pokerqxb/) os carrosséis e stories aprovados, no horário marcado.

Este repositório é público. As artes entram aqui só depois de aprovadas.

## Como um post sai

1. As imagens (JPEG, 1080 × 1350) vão para `artes/`.
2. O post entra em `fila.json`:
   ```json
   { "id": "01-exemplo", "quando": "2027-01-05T19:00:00-03:00", "aprovado": true,
     "imagens": ["01-exemplo-1.jpg", "01-exemplo-2.jpg"], "legenda": "Texto do post" }
   ```
   Para um story, use `"story": true`, uma única imagem (1080 × 1920) e nenhuma legenda.
3. O fluxo **Publicar** roda à noite, a cada 15 minutos, e envia o que estiver aprovado e na hora. O GitHub pode atrasar a execução; depois de 6 horas o post não sai e precisa ser remarcado.
4. O resultado fica em `estado/`, um arquivo por post. Um post com a situação `enviando` precisa ser conferido no Instagram: se não saiu, apague o arquivo dele.

## Conferir sem publicar

Em **Actions > Publicar > Run workflow**, deixe marcado "Só verificar". Ele testa o token e a leitura de uma imagem, sem publicar nada.

## Token

Fica no segredo `IG_TOKEN` (Settings > Secrets and variables > Actions). Nunca vai para um arquivo, commit ou conversa. Se vazar, remova o aplicativo no portfólio empresarial da Meta e gere outro.
