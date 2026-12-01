# Acropole Predict: o que falta para a candidatura ao Circle Developer Grants

Fonte: a página oficial https://www.circle.com/grants (lida em 30/11/2026). Confirme sempre na página, porque os critérios podem mudar.

## O que a Circle diz que avalia

1. **Alinhamento com a plataforma:** a Arc é central no fluxo de valor, liquidez ou liquidação, e produtos da Circle (USDC, Wallets, CCTP, Nanopayments, Gateway) são peças reais da arquitetura.
2. **Time:** capacidade comprovada de entregar, responsável técnico claro, experiência que combine com o problema.
3. **Tração e caminho para o sucesso:** evidência de uso, pilotos, parcerias ou receita, ou um caminho crível até isso. A Circle pesa mais "um caminho crível para independência financeira" do que a dependência contínua de grants.
4. **Impacto no ecossistema:** expandir o uso de USDC e fortalecer a Arc.
5. **Mínimo para enviar:** produto funcionando, roadmap técnico com o papel da Arc e dos produtos Circle, e pelo menos uma integração Circle demonstrada em vídeo (sem ela não é desqualificação automática, mas o roadmap precisa mostrar o que e quando).
6. **A candidatura pede:** negócio, integrações Circle e Arc, roadmap do produto e **marcos propostos**.
7. Prediction markets é uma das 6 áreas prioritárias, descrita como mercados "para resultados econômicos e financeiros", com liquidação instantânea e determinística em stablecoin. A rede não precisa estar em produção (mainnet), o deploy costuma ser um marco do grant. Finalistas passam por verificações (screenings).

## Onde o projeto já atende

| Critério | Situação |
| --- | --- |
| Produto funcionando | Sim, na Arc Testnet: criar mercado, apostar, resolver, resgatar, contrato com revisão e 119 testes |
| Roadmap técnico | Sim, página Roadmap no app e seção no pitch |
| Área prioritária | Sim, prediction markets, e os mercados de preço e de métricas da Arc são "econômicos e financeiros" |
| USDC como liquidação | Sim, todas as apostas e prêmios em USDC |
| Arc como camada de liquidação | Sim, o contrato está na Arc Testnet e o roadmap prevê a mainnet |

## O que falta, por prioridade

### Prioridade alta (a candidatura depende disso)

1. **Uma integração Circle funcionando e gravada em vídeo.** O bridge (App Kit, CCTP) e o login por passkey (Modular Wallets) estão construídos, mas **nunca foram testados com transações reais**. Faça o teste do bridge com 1 USDC e configure a chave da Circle para a passkey. Sem isso, o vídeo só mostra USDC, que a Circle conta como pouco.
2. **Modelo de negócio e caminho para receita.** O contrato atual não cobra taxa (de propósito, para testes). A Circle pergunta como o projeto fica de pé sem grants. Escreva no pitch, mesmo que como plano: taxa pequena por mercado ou por aposta para a versão de mainnet, comissão para criadores de mercados, serviços para integradores. Isso exige um contrato novo na fase de mainnet.
3. **Tração com números reais.** Hoje há poucas carteiras (amigos). Antes da candidatura, junte: carteiras diferentes, mercados criados, volume apostado, resultados resolvidos, tudo com links do explorer. O app já mostra mercados, volume total e ranking. Uma tela só de estatísticas ajudaria na demonstração (eu posso adicionar).
4. **Marcos propostos com entregas e valores.** O pitch tem 3 marcos, mas sem orçamento. Defina 3 a 5 marcos com entrega verificável, prazo e valor (por exemplo: bridge e passkey em produção, mainnet com auditoria, resolução por oráculo, primeiras N carteiras). A Circle paga conforme os marcos.

### Prioridade média

5. **Time e responsabilidade técnica.** O projeto é de uma pessoa, com desenvolvimento assistido por IA (isso é verdade e vale dizer). Mostre o que você já entregou (deploys em outras redes, a versão na Base), um repositório público no GitHub com o código, e seus perfis (X, Discord, LinkedIn). Diga quem mantém o quê. Se tiver alguém para ajudar (revisão, jurídico), cite.
6. **Impacto no ecossistema Arc.** Explique como o projeto aumenta o uso de USDC e ajuda outros: mercados criados por qualquer pessoa, código aberto, templates reutilizáveis, dados de mercado abertos. Pense em publicar o código e as interfaces do contrato.
7. **Foco em resultados econômicos e financeiros.** A Circle descreve a área como mercados "para resultados econômicos e financeiros". Mantenha mercados de preços, câmbio, TVL e métricas da Arc em destaque, e deixe os esportivos e de entretenimento como secundários. A área "stablecoin FX" também é prioritária: mercados de câmbio (EUR/USD, por exemplo) conectam as duas.
8. **Mais produtos Circle como peças reais.** O roadmap cita Gateway (saldo unificado) e EURC. Para o grant, mostrar um segundo produto funcionando (além do bridge e da passkey) fortalece o item "alinhamento". O Gateway é a próxima escolha mais natural.

### Prioridade para a fase de mainnet (não precisa estar pronta agora)

9. **Auditoria independente** do contrato antes de dinheiro real.
10. **Aspectos legais e de conformidade.** Mercados de previsão com dinheiro real são regulados de formas diferentes em cada país, e finalistas passam por verificações. Prepare: termos de uso, política de risco, restrição por país se necessário, aviso de que é teste enquanto estiver na testnet. Consulte um advogado antes de abrir a usuários com valor real.
11. **Resolução menos dependente de uma pessoa.** O contrato v2 já tem janela de contestação e papel de resolvedor separado. O passo seguinte é o bot (ou oráculo onchain) com chaves separadas.
12. **Resultados do dia a dia:** resolver os mercados no horário, com prints e fonte, cria histórico de confiança.

## Sugestão de ordem para a semana

1. Testar bridge e passkey (e gravar um trecho de vídeo de cada).
2. Rodar o ciclo completo no contrato v2 com um mercado de teste.
3. Criar 5 a 10 mercados, convidar amigos e acumular números.
4. Escrever no pitch: modelo de negócio, marcos com valores, equipe, conformidade.
5. Atualizar o pitch com os números e links reais e gravar o vídeo.

Observação: eu não tenho acesso ao portal de candidatura, então confira os campos exatos do formulário quando for preencher.
