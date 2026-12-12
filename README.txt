StorySound AI v0.4.3

O aplicativo usa reconhecimento de voz em português do navegador e regras de texto para tocar efeitos da história. Abra pelo Chrome no Android, toque em Iniciar leitura e permita o microfone. O teste de texto funciona sem microfone.

A biblioteca da v0.3 inclui gravações de latido, uivo, batidas, chuva, passos, porta rangendo, pássaros, trovão e mar. Os demais sons continuam sintetizados. Latido, batidas e passos alternam entre duas versões disponíveis, no teste e na leitura. Os créditos e as licenças ficam em audio/creditos.html.

A seção Volumes tem um controle para efeitos pontuais e outro para sons ambientes (chuva, mar e vento). A v0.2.2 reduz o nível máximo da ambientação e prioriza a versão atual da página quando há conexão. A ambientação fica mais baixa durante a fala detectada pelo navegador. A captação continua a cargo do Chrome. A redução depende dos eventos de início e fim de fala que o navegador disponibiliza.

Decisões da v0.2

- As gravações são WAV mono de 24 kHz. O conjunto da v0.3 tem cerca de 2,7 MB. Hospedar os arquivos junto com o aplicativo evita conexões a outros servidores durante a leitura. WAV preserva a emenda da chuva e mantém a preparação simples para este tamanho de biblioteca.
- O aplicativo começa a baixar as gravações ao abrir. O botão de leitura prepara os buffers antes de iniciar o microfone. Uma gravação que falhou fica indisponível naquela tentativa, e os outros sons continuam funcionando. O botão pode tentar novamente numa nova sessão. Os gatilhos não esperam downloads durante a leitura.
- O latido, o uivo e a batida têm a espera silenciosa inicial reduzida. A chuva tem um ciclo de 18,5 segundos com sobreposição na emenda e um volume menor que o dos efeitos pontuais.
- O diagnóstico mede o tempo entre a entrega da transcrição final e o agendamento de cada efeito pontual. A medida exclui o tempo de reconhecimento de voz e a latência até o alto-falante.
- As regras continuam usando transcrições finais para reduzir disparos indevidos. O modo Moderada toca até um efeito pontual por resultado final, e Imersiva até três novos efeitos por bloco de frase processado de uma vez, sem descontar os efeitos que já saíram antecipados. Para comparar os sons no teste de texto, use uma frase por vez.
- O cache da versão inclui a página, o script e os áudios. Funciona para o teste de texto depois de uma visita bem-sucedida. O reconhecimento do navegador pode precisar de internet e enviar áudio ao provedor do serviço.

Validação no Samsung

1. Reabra o app, confira a versão no rodapé e comece a leitura.
2. Leia “O cachorro latiu”, “O lobo uivou” e “Ela bateu na porta”, com pausas entre as frases. Confira se cada gravação é reconhecível.
3. Leia “Começou a chover”, deixe tocar por mais de 20 segundos e leia “A chuva parou”. Confira a emenda e a saída gradual. Teste também Silenciar tudo.
4. Leia “O lobo não uivou” e confirme que o efeito não toca.
5. Para verificar a meta proposta de 500 ms, use uma gravação feita por outro aparelho e compare o fim da palavra com o início audível do efeito. Repita no Samsung com pausas e velocidades diferentes. O diagnóstico interno permite separar o tempo que o app controla.

Volume e entrada de novas gravações

A v0.2.3 amplia a faixa dos efeitos pontuais até 120%, guarda os dois volumes no navegador e adiciona a seção Comparar os sons. O botão Chuva inicia ou encerra a chuva e permite ouvir os efeitos pontuais com ela ao fundo.

Ao incluir um efeito pontual, primeiro corte o silêncio antes do ataque. Calcule a maior média quadrática (RMS) em janelas deslizantes de 100 ms, com passos de 10 ms. Use como referência de partida RMS 0,23 após o ganho do efeito e verifique os picos antes de ajustar. Se a gravação não comportar esse ganho sem distorcer, reduza os picos ou escolha outra tomada. Os sons ambientes têm seu próprio nível de referência.

Latido, uivo e batidas ficam entre 0,229 e 0,231 por esse critério. O valor serve como referência técnica. O teste final consiste em alternar as gravações na seção Comparar os sons, com o mesmo volume, no alto-falante do Samsung, e corrigir diferenças percebidas antes de publicar.

Validação adicional da v0.3

Abra Comparar os sons e toque duas vezes em Latido, Batidas e Passos para comparar as duas versões. Alterne Chuva e Mar para testar a troca de ambientes. Experimente “O menino caminhou pela floresta. Os pássaros cantaram. De repente, trovejou. Ele bateu na porta. A porta rangeu. Lá longe, ouviam-se as ondas do mar.” Leia com uma pausa breve entre as frases. No modo Suave, passos continuam desativados durante a leitura.

Diagnóstico e ambiente na v0.3.1

O diagnóstico guarda o trecho final e mostra se cada gatilho tocou ou foi bloqueado pelo modo, pela repetição recente, por negação ou hipótese, por uma gravação indisponível ou por um controle desativado. Trechos sem correspondência aparecem como Sem gatilho. A comparação pode simular a mesma redução de ambiente usada durante a fala. A simulação fica desativada durante a leitura, quando o Chrome determina o início e o fim da fala. O ganho do mar foi aumentado em aproximadamente 2,2 dB antes do controle de ambientes. O ajuste final depende da escuta no Samsung.

Na v0.3.2, a redução de ambiente durante a fala pode ser ligada ou desligada a qualquer momento. A opção é salva. As duas gravações de passos tocam com ganho menor e menos agudos.
No modo Imersiva, alguns gatilhos claros podem tocar antes da transcrição final quando permanecem estáveis por 180 ms. O diagnóstico marca esses casos como Efeito antecipado. A confirmação final não repete o mesmo som. Trechos que o Chrome entrega só no fim ainda são tratados normalmente pela transcrição final.

Teste de captação da v0.4

Use Teste guiado de captação e repita a passagem perto do aparelho, na posição normal de leitura com chuva e na mesma posição sem ambiente. Mantenha intensidade, volume e redução durante a fala iguais nas três rodadas. O diagnóstico identifica as etapas e pode ser copiado pelo botão Copiar diagnóstico. O texto fica na página até o app recarregar. A exportação copia o histórico visível para a área de transferência, para que o usuário possa escolher onde colar.

A v0.4.1 usa um rangido de porta mais longo e agudo, mantendo o nível de referência dos demais efeitos.

Na v0.4.2, a Imersiva aplica o limite a efeitos agendados juntos. Eles não esgotam uma transcrição longa quando chegam em momentos diferentes. A variante final “o lobo e vou” pode acionar o uivo. O diagnóstico do teste guiado informa quando só foi transcrito “o lobo”.

A v0.4.3 habilita a leitura e o teste guiado de acordo com a API de voz disponível no navegador. O Chrome no Android é a referência de teste. Se a API não estiver disponível, a página informa isso junto aos controles de voz e mantém Comparar os sons e Teste sem microfone acessíveis.
