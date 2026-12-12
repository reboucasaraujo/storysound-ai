StorySound AI v0.2.3

O aplicativo usa reconhecimento de voz em português do navegador e regras de texto para tocar efeitos da história. Abra pelo Chrome no Android, toque em Iniciar leitura e permita o microfone. O teste de texto funciona sem microfone.

Nesta versão foram substituídos os efeitos de latido, uivo, batidas e chuva. Os outros efeitos continuam sintetizados. Os créditos e as licenças ficam em audio/creditos.html.

A seção Volumes tem um controle para efeitos pontuais e outro para sons ambientes (chuva, mar e vento). A v0.2.2 reduz o nível máximo da ambientação e prioriza a versão atual da página quando há conexão. A ambientação fica mais baixa durante a fala detectada pelo navegador. A captação continua a cargo do Chrome. A redução depende dos eventos de início e fim de fala que o navegador disponibiliza.

Decisões da v0.2

- Os quatro arquivos são WAV mono de 24 kHz. O conjunto tem cerca de 1,2 MB. Hospedar os arquivos junto com o aplicativo evita conexões a outros servidores durante a leitura. WAV preserva a emenda da chuva e mantém a preparação simples para este tamanho de biblioteca.
- O aplicativo começa a baixar as gravações ao abrir. O botão de leitura prepara os buffers antes de iniciar o microfone. Uma gravação que falhou fica indisponível naquela tentativa, e os outros sons continuam funcionando. O botão pode tentar novamente numa nova sessão. Os gatilhos não esperam downloads durante a leitura.
- O latido, o uivo e a batida têm a espera silenciosa inicial reduzida. A chuva tem um ciclo de 18,5 segundos com sobreposição na emenda e um volume menor que o dos efeitos pontuais.
- O diagnóstico mede o tempo entre a entrega da transcrição final e o agendamento de cada efeito pontual. A medida exclui o tempo de reconhecimento de voz e a latência até o alto-falante.
- As regras continuam usando transcrições finais para reduzir disparos indevidos. O modo Moderada toca até um efeito pontual por resultado final, e Imersiva até três. Para comparar os sons no teste de texto, use uma frase por vez.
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
