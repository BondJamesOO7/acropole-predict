# Plano: apostas em EURC

Status: adiado. Decisão: o EURC fica para a fase de mainnet, só se houver demanda. Está no roadmap do app como item planejado. Nada foi implementado.

## Objetivo

Permitir mercados em que a aposta e o prêmio são em EURC (o euro digital da Circle), além dos mercados em USDC que já existem. O diferencial é abrir mercados de câmbio (por exemplo "EUR/USD acima de 1,10 no fechamento de hoje?") liquidados em uma stablecoin de euro.

## O que preciso confirmar antes de construir

Nada disso está nos registros do Arc Studio, então não vou chutar:

1. Endereço oficial do EURC na Arc Testnet (documentação da Circle e da Arc).
2. Número de casas decimais do EURC na Arc Testnet (esperado 6, mas confirmo).
3. Se o Circle Faucet entrega EURC na Arc Testnet. Sem isso, seus amigos não conseguem testar.
4. Se o token é comum (sem taxa de transferência, sem rebase, sem bloqueio especial que quebre o contrato). O contrato assume um token ERC-20 padrão.

## Contrato

O token da aposta é definido na criação do contrato e não muda depois. O contrato atual só aceita USDC.

- **Solução:** publicar uma segunda cópia do mesmo contrato, apontando para o EURC. O código é o mesmo, então a revisão de segurança e os testes já feitos continuam valendo.
- **Pools separados:** cada contrato tem seus próprios mercados, apostas e prêmios. Nada se mistura com o USDC.
- **Testes novos:** rodar a suíte existente com um token de teste de 6 decimais (já existe) e confirmar o comportamento com o EURC real na testnet, com uma aposta pequena.
- **Dono do contrato:** continua sendo a carteira que publica. Hoje o dono é uma carteira da plataforma. Se você quiser ser o dono (resolução de reserva), avise antes do deploy.
- **Risco:** se o EURC tiver bloqueio de endereços (como o USDC pode ter), um endereço bloqueado não consegue sacar, mas os outros jogadores não são afetados.

Custo de mudança: baixo (um deploy, sem alterar o código do contrato).

## Site

Hoje o site assume um contrato e um token (USDC). Ele leria dois contratos:

| Parte | O que muda |
|---|---|
| Configuração | Lista de "mercados por token": USDC e EURC, cada um com endereço do contrato, do token e símbolo |
| Lista de mercados | Junta os mercados dos dois contratos, com um selo "USDC" ou "EURC" em cada card |
| Filtro | Novo filtro por token (All, USDC, EURC) |
| Painel de aposta | Mostra o saldo e o botão Max do token do mercado, e o aviso "Allow EURC" |
| Criar mercado | Novo seletor "Bet in" (USDC ou EURC); seed e saldo usam o token escolhido |
| Meus mercados e prêmios | Mostram o símbolo certo e resgatam no contrato certo |
| Painel da carteira | Mostra os dois saldos (USDC e EURC) separados, sem somar |
| Ranking e feed | Separados por token (somar USDC com EURC não faz sentido) |
| Bridge e faucet | Continuam em USDC. O botão do faucet avisa para escolher EURC quando for o caso |
| Traduções | Novos textos nos 4 idiomas |

Regras a respeitar:
- Na Arc, o gás é pago em USDC. Quem aposta em EURC ainda precisa de um pouco de USDC para as taxas (a passkey tem as taxas pagas).
- Nunca somar saldos de tokens diferentes como se fossem uma coisa só.
- Os valores em EURC são mostrados em EUR, sem converter para dólar.

Custo de mudança: médio (várias telas, porque hoje o token está fixo no código).

## Mercados de câmbio (o diferencial)

Modelos de um toque novos, na mesma lógica de hoje:
- "EUR/USD higher on {data} than on {data}?"
- Fonte: a mesma política já definida (CoinGecko, com CoinMarketCap como reserva) quando houver o par; senão precisamos definir outra fonte de câmbio e escrevê-la na regra antes de abrir o mercado.
- Mesmos horários e a mesma regra de fechamento 2 horas antes do resultado.

Pergunta em aberto para você: qual fonte vale para EUR/USD (por exemplo CoinGecko ou o site do Banco Central Europeu)?

## Passos

1. Confirmar endereço, decimais e faucet do EURC.
2. Publicar o contrato do EURC na Arc Testnet.
3. Ajustar o site (configuração, lista, painel de aposta, criar mercado, carteira).
4. Atualizar traduções, README, roadmap e pitch.
5. Você testa com uma aposta pequena em EURC.
6. Publicar na Vercel.

## O que não entra agora

- cirBTC: fica para depois (decimais diferentes e preço oscilante).
- Misturar tokens no mesmo mercado.
- Conversão automática USDC para EURC.

## Riscos

| Risco | Efeito | Mitigação |
|---|---|---|
| Endereço errado do EURC | Apostas falham ou vão para o token errado | Só usar o endereço oficial e testar com 1 EURC |
| Sem faucet de EURC | Amigos não conseguem testar | Confirmar antes; senão, lançar só para quem já tem EURC |
| Liquidez dividida | Mercados com pouco volume | Poucos mercados em EURC, com seed |
| Confusão de moedas na tela | Aposta no token errado | Selo do token em cada card e no painel de aposta |
| Fonte de câmbio ambígua | Disputa sobre o resultado | Fonte única escrita na regra de cada mercado |
