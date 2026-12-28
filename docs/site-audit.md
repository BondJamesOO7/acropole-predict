# Auditoria do site (28 dez 2026)

Feita sobre o código que está no ar (commit `9512fae` do GitHub) e sobre a blockchain. Não foi feita num navegador: as telas não foram vistas.

## O que foi verificado

| Área | Como | Resultado |
|---|---|---|
| Código | `bun run check`, `check:api`, `check:i18n`, build de produção | Sem erros. 686 textos em 14 idiomas, 0 faltando |
| Segredos | Procurados nos arquivos do site e no Git | Nenhum encontrado. `.env` fora do Git |
| Rotas do servidor | Testadas no site publicado | Faucet, preços, ocultar e Zerion respondem. Pedidos inválidos são recusados |
| Contratos | Lidos na Arc Testnet | v2: 344 mercados, v1: 10. Dono e resolvedor são a mesma carteira |
| Mercados | Comparados com a fonte do resultado | Veja abaixo |
| Faucet | Saldo da carteira | Cerca de 85 USDC |
| Resolvedor automático | `/api/auto-resolve?status=1` | Carteira com cerca de 59 USDC, sem alerta de saldo baixo |

## Mercados (354 lidos)

- **Estado:** 19 abertos, 308 encerrados, 5 em reembolso. 22 estão ocultos (3 em reembolso, 19 encerrados). Nenhum está parado esperando resultado.
- **Conferência:** 312 comparados com a fonte. **301 batem**, 8 estão perto demais para decidir (menos de 0,15%), **3 divergem**, 11 têm regra escrita à mão e 9 ainda não venceram.
- **As 3 divergências são os primeiros testes, de novembro e dezembro, antes da regra de contestação:**
  - v2 #1 (BTC acima de $60.500): o título pede $60.500 (fonte: NO), a regra escrita comparava com o dia anterior (registrado: YES). Ninguém apostou em YES, então virou reembolso.
  - v1 #4 (SOL, 28/11): registrado NO, fonte YES. Ninguém apostou em NO, então virou reembolso.
  - v1 #5 (HYPE, 28/11): registrado NO, fonte YES. Só havia 1 USDC em NO, que voltou para quem apostou.
  - Nenhum dinheiro foi perdido. O contrato v1 não permite corrigir, e a janela do v2 #1 já fechou.
- **Mercados automáticos recentes:** os de janelas curtas (4h, 8h, 12h, 24h) foram conferidos no segundo exato com a DefiLlama, e os de ações pelo Yahoo Finance. Todos batem.

### Correção ao relatório de 3 dez (`market-audit.md`)
Eu escrevi que v1 #4, #7, #9 e #10 "expiraram sem resultado". Estava errado: todos tiveram resultado e viraram reembolso porque não havia apostas no lado vencedor. Só o v1 #4 tem resultado diferente da fonte.

### Um alerta que parece erro e não é
A conferência por CoinGecko dos mercados de janela curta com mais de 1 dia mostra "diverge" em 12 deles. Isso vem do dado da CoinGecko, que depois de 1 dia só tem um ponto por hora. Com o preço exato da DefiLlama, os 12 batem. O resolvedor grava o resultado na hora, com dado de 5 em 5 minutos, e a página de provas deve mostrar essa prova gravada.

## O que foi corrigido

1. **Chave do resolvedor:** o servidor aceitava, como reserva, a chave da faucet ou uma `PRIVATE_KEY` genérica. Se `RESOLVER_PRIVATE_KEY` faltasse, ele assinaria com a carteira errada sem avisar. Agora só usa `RESOLVER_PRIVATE_KEY` ou `ORACLE_PRIVATE_KEY`.
2. **Varredura diária aberta a todos:** `GET /api/auto-resolve` fazia a varredura dos últimos 35 mercados para qualquer visitante, gastando chamadas à CoinGecko e ao RPC. Se a variável `CRON_SECRET` existir, a varredura só roda com ela (a Vercel envia sozinha nas tarefas agendadas). O pedido de um mercado nomeado e o `?status=1` continuam públicos.
3. **Nomes de variáveis à mostra:** `/api/hidden` listava os nomes das variáveis do servidor (`KV_REST_API_URL` e `KV_REST_API_TOKEN`). Removido.
4. **Cabeçalhos de segurança:** `vercel.json` agora envia `X-Content-Type-Options`, `Referrer-Policy` e `X-Frame-Options`.

## O que falta fazer (precisa de você)

1. **Criar `CRON_SECRET` na Vercel** (qualquer texto longo e aleatório), para valer a correção 2.
2. **Separar as carteiras:** a chave do resolvedor automático no servidor é a da carteira 2, que também é a **dona** do contrato. Quem acessar o projeto da Vercel pode corrigir resultados e trocar o resolvedor. Crie uma carteira só para o resolvedor, dê a ela o papel com `setResolver` (usando a carteira 2) e mantenha a chave da carteira 2 fora do servidor.
3. **Mercados criados pela sua carteira pessoal:** todos os que amostrei (de 2 a 28/12) têm como criador `0xfb2E...6ADE`. Se uma chave dessa carteira está num servidor, troque por uma carteira só de testnet.
4. **Não escreva "audited"** em nenhum texto sem auditoria independente. Os contratos tiveram revisão automática e testes.
5. **Zerion:** cobre só a mainnet da Arc, então o painel de portfólio não mostra a testnet.
6. **Antes de enviar o grant:** rode `bun run scripts/audit-markets.ts` de novo. Use `PRICE_API_BASE=https://acropole-predict.vercel.app` para ler os preços do cache do site.
