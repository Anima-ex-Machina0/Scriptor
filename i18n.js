"use strict";

const baseUiLanguages = new Map([
    ["ru", "Русский"], ["en", "English"], ["uk", "Українська"],
    ["de", "Deutsch"], ["fr", "Français"], ["es", "Español"]
]);
const uiLanguages = new Map(baseUiLanguages);
for (const id of Object.keys(expandedLocales)) {
    uiLanguages.set(id, new Intl.DisplayNames(id, {type: "language", languageDisplay: "standard"}).of(id));
}
const rtlUiLanguages = new Set(["ar", "fa", "he", "ur", "ps", "sd", "ug"]);

// Source text followed by English, Ukrainian, German, French and Spanish.
const interfaceMessages = `
Язык интерфейса|Interface language|Мова інтерфейсу|Benutzersprache|Langue de l’interface|Idioma de la interfaz
О программе|About|Про програму|Über Scriptor|À propos|Acerca de
Scriptor превращает набранный текст в рукописные страницы. Загружайте образцы почерка, настраивайте тетрадные листы, готовьте их к печати и добавляйте текст на фотографии.|Scriptor turns typed text into handwritten pages. Upload handwriting samples, customize notebook pages, prepare them for printing, and add text to photos.|Scriptor перетворює набраний текст на рукописні сторінки. Завантажуйте зразки почерку, налаштовуйте зошитові аркуші, готуйте їх до друку та додавайте текст до фотографій.|Scriptor verwandelt getippten Text in handschriftliche Seiten. Laden Sie Schriftproben hoch, gestalten Sie Heftseiten, bereiten Sie sie zum Drucken vor und fügen Sie Fotos Text hinzu.|Scriptor transforme le texte saisi en pages manuscrites. Importez des échantillons d’écriture, personnalisez les pages, préparez-les pour l’impression et ajoutez du texte à vos photos.|Scriptor convierte el texto escrito a máquina en páginas manuscritas. Sube muestras de escritura, personaliza las páginas, prepáralas para imprimir y añade texto a las fotos.
Разработчик|Developer|Розробник|Entwickler|Développeur|Desarrollador
Поддержать на Boosty|Support on Boosty|Підтримати на Boosty|Auf Boosty unterstützen|Soutenir sur Boosty|Apoyar en Boosty
Закрыть|Close|Закрити|Schließen|Fermer|Cerrar
Как в системе|System default|Як у системі|Systemsprache|Langue du système|Idioma del sistema
Печать / PDF|Print / PDF|Друк / PDF|Drucken / PDF|Imprimer / PDF|Imprimir / PDF
Параметры печати|Print settings|Налаштування друку|Druckeinstellungen|Paramètres d’impression|Ajustes de impresión
Формат бумаги|Paper size|Формат паперу|Papierformat|Format du papier|Tamaño del papel
Ориентация|Orientation|Орієнтація|Ausrichtung|Orientation|Orientación
Книжная|Portrait|Книжкова|Hochformat|Portrait|Vertical
Альбомная|Landscape|Альбомна|Querformat|Paysage|Horizontal
Страниц на стороне|Pages per side|Сторінок на боці|Seiten pro Blattseite|Pages par face|Páginas por cara
Метки для отверстий|Hole marks|Мітки для отворів|Lochmarken|Repères de perforation|Marcas para perforar
Без меток|No marks|Без міток|Keine Marken|Sans repères|Sin marcas
По обе стороны сгиба|On both sides of the fold|По обидва боки згину|Beidseits des Falzes|De part et d’autre du pli|A ambos lados del pliegue
Отверстий на странице|Holes per page|Отворів на сторінці|Löcher pro Seite|Trous par page|Agujeros por página
Отступ от края, мм|Distance from edge, mm|Відступ від краю, мм|Abstand zum Rand, mm|Distance au bord, mm|Distancia al borde, mm
Между метками, мм|Distance between marks, mm|Між мітками, мм|Abstand zwischen Marken, mm|Distance entre les repères, mm|Distancia entre marcas, mm
Двусторонняя печать|Double-sided printing|Двосторонній друк|Beidseitiger Druck|Impression recto verso|Impresión a doble cara
Стороны листов|Sheet sides|Боки аркушів|Blattseiten|Faces des feuilles|Caras de las hojas
Обе стороны|Both sides|Обидва боки|Beide Seiten|Recto verso|Ambas caras
Только лицевые|Front sides only|Лише лицьові|Nur Vorderseiten|Rectos uniquement|Solo anversos
Только оборотные|Back sides only|Лише зворотні|Nur Rückseiten|Versos uniquement|Solo reversos
Обороты в обратном порядке|Back sides in reverse order|Зворотні боки у зворотному порядку|Rückseiten in umgekehrter Reihenfolge|Versos en ordre inverse|Reversos en orden inverso
Включите двустороннюю печать в диалоге принтера.|Enable double-sided printing in the printer dialog.|Увімкніть двосторонній друк у діалозі принтера.|Aktivieren Sie den beidseitigen Druck im Druckdialog.|Activez le recto verso dans la boîte de dialogue de l’imprimante.|Activa la impresión a doble cara en el diálogo de la impresora.
Печатайте лицевые и оборотные стороны отдельными проходами.|Print the front and back sides in separate passes.|Друкуйте лицьові та зворотні боки окремими проходами.|Drucken Sie Vorder- und Rückseiten in getrennten Durchgängen.|Imprimez les rectos et les versos séparément.|Imprime los anversos y los reversos por separado.
Переворот по короткому краю.|Flip on the short edge.|Переворот за коротким краєм.|An der kurzen Kante wenden.|Retourner sur le bord court.|Voltea por el borde corto.
Переворот по длинному краю.|Flip on the long edge.|Переворот за довгим краєм.|An der langen Kante wenden.|Retourner sur le bord long.|Voltea por el borde largo.
Уложите листы лицевой стороной вверх в порядке предпросмотра. После разрезания переверните левую стопку и положите её под правую.|Stack the sheets face up in preview order. After cutting, flip the left stack and place it under the right stack.|Складіть аркуші лицьовим боком догори в порядку попереднього перегляду. Після розрізання переверніть ліву стопку й покладіть її під праву.|Legen Sie die Blätter mit der Vorderseite nach oben in der Reihenfolge der Vorschau. Drehen Sie nach dem Schneiden den linken Stapel um und legen Sie ihn unter den rechten.|Empilez les feuilles recto vers le haut dans l’ordre de l’aperçu. Après la découpe, retournez la pile de gauche et placez-la sous celle de droite.|Apila las hojas con el anverso hacia arriba en el orden de la vista previa. Tras cortar, da la vuelta a la pila izquierda y colócala debajo de la derecha.
Уложите листы лицевой стороной вверх в порядке предпросмотра. После разрезания переверните верхнюю стопку и положите её под нижнюю.|Stack the sheets face up in preview order. After cutting, flip the stack from the top half and place it under the stack from the bottom half.|Складіть аркуші лицьовим боком догори в порядку попереднього перегляду. Після розрізання переверніть верхню стопку й покладіть її під нижню.|Legen Sie die Blätter mit der Vorderseite nach oben in der Reihenfolge der Vorschau. Drehen Sie nach dem Schneiden den Stapel der oberen Hälften um und legen Sie ihn unter den der unteren Hälften.|Empilez les feuilles recto vers le haut dans l’ordre de l’aperçu. Après la découpe, retournez la pile des moitiés supérieures et placez-la sous celle des moitiés inférieures.|Apila las hojas con el anverso hacia arriba en el orden de la vista previa. Tras cortar, da la vuelta a la pila de las mitades superiores y colócala debajo de la de las mitades inferiores.
Разделы Scriptor|Scriptor sections|Розділи Scriptor|Scriptor-Bereiche|Sections de Scriptor|Secciones de Scriptor
Редактор|Editor|Редактор|Editor|Éditeur|Editor
Образец почерка|Handwriting sample|Зразок почерку|Handschriftprobe|Échantillon d’écriture|Muestra de escritura
Фотографии|Photos|Фотографії|Fotos|Photos|Fotos
Рукописный лист|Handwritten page|Рукописна сторінка|Handschriftliche Seite|Page manuscrite|Página manuscrita
Оформление и печать|Layout and printing|Оформлення й друк|Layout und Druck|Mise en page et impression|Diseño e impresión
Формат|Paper size|Формат|Papierformat|Format du papier|Tamaño del papel
Разлиновка|Ruling|Лініювання|Lineatur|Réglure|Rayado
Клетка 5 мм|5 mm grid|Клітинка 5 мм|5-mm-Karo|Carreaux de 5 mm|Cuadrícula de 5 mm
Линейка|Lines|Лінійка|Linien|Lignes|Líneas
Без линий|Unruled|Без ліній|Ohne Linien|Sans réglure|Sin líneas
Размер букв, мм|Letter size, mm|Розмір літер, мм|Buchstabengröße, mm|Taille des lettres, mm|Tamaño de letra, mm
Шаг строк, мм|Line spacing, mm|Крок рядків, мм|Zeilenabstand, mm|Interligne, mm|Interlineado, mm
Наклон, °|Slant, °|Нахил, °|Neigung, °|Inclinaison, °|Inclinación, °
Цвет чернил|Ink color|Колір чорнила|Tintenfarbe|Couleur de l’encre|Color de la tinta
Привязывать текст к разлиновке|Align text to ruling|Вирівнювати текст за лініями|Text an Lineatur ausrichten|Aligner le texte sur la réglure|Alinear el texto con el rayado
Соединять буквы внутри слов|Join letters within words|З’єднувати літери в словах|Buchstaben in Wörtern verbinden|Relier les lettres dans les mots|Unir las letras dentro de las palabras
Вариативность почерка|Handwriting variation|Варіативність почерку|Variation der Handschrift|Variation de l’écriture manuscrite|Variación de la escritura a mano
Переносить слова по слогам|Hyphenate words|Переносити слова за складами|Wörter trennen|Activer la césure|Separar palabras por sílabas
Поля страницы|Page margins|Поля сторінки|Seitenränder|Marges de la page|Márgenes de página
Тетрадный разворот|Facing pages|Розворот зошита|Doppelseiten|Pages en vis-à-vis|Páginas enfrentadas
Внутреннее, мм|Inner, mm|Внутрішнє, мм|Innen, mm|Intérieure, mm|Interior, mm
Внешнее, мм|Outer, mm|Зовнішнє, мм|Außen, mm|Extérieure, mm|Exterior, mm
Слева, мм|Left, mm|Ліворуч, мм|Links, mm|Gauche, mm|Izquierdo, mm
Справа, мм|Right, mm|Праворуч, мм|Rechts, mm|Droite, mm|Derecho, mm
Сверху, мм|Top, mm|Згори, мм|Oben, mm|Supérieure, mm|Superior, mm
Снизу, мм|Bottom, mm|Знизу, мм|Unten, mm|Inférieure, mm|Inferior, mm
Калибровка печати|Print calibration|Калібрування друку|Druckkalibrierung|Calibrage de l’impression|Calibración de impresión
Сдвиг вправо, мм|Shift right, mm|Зсув праворуч, мм|Versatz nach rechts, mm|Décalage à droite, mm|Desplazar a la derecha, mm
Сдвиг вниз, мм|Shift down, mm|Зсув униз, мм|Versatz nach unten, mm|Décalage vers le bas, mm|Desplazar hacia abajo, mm
Ваш почерк|Your handwriting|Ваш почерк|Ihre Handschrift|Votre écriture|Tu escritura
Открыть образец почерка|Open handwriting samples|Відкрити зразки почерку|Handschriftproben öffnen|Ouvrir les échantillons d’écriture|Abrir muestras de escritura
Перенос черновика и почерка|Transfer draft and handwriting|Перенесення чернетки й почерку|Entwurf und Handschrift übertragen|Transférer le brouillon et l’écriture|Transferir borrador y escritura
Скачать копию|Download backup|Завантажити копію|Sicherung herunterladen|Télécharger une sauvegarde|Descargar copia de seguridad
Восстановить из копии|Restore from backup|Відновити з копії|Aus Sicherung wiederherstellen|Restaurer une sauvegarde|Restaurar desde una copia
Редактор документа|Document editor|Редактор документа|Dokumenteditor|Éditeur de document|Editor de documentos
Документ|Document|Документ|Dokument|Document|Documento
Щёлкните по листу, чтобы писать или вставить таблицу через Ctrl+V.|Click the page to type or paste a table with Ctrl+V.|Клацніть на сторінці, щоб писати або вставити таблицю через Ctrl+V.|Klicken Sie auf die Seite, um zu schreiben oder mit Strg+V eine Tabelle einzufügen.|Cliquez sur la page pour écrire ou coller un tableau avec Ctrl+V.|Haz clic en la página para escribir o pegar una tabla con Ctrl+V.
Текст документа|Document text|Текст документа|Dokumenttext|Texte du document|Texto del documento
Выбранный образец|Selected sample|Вибраний зразок|Ausgewählte Probe|Échantillon sélectionné|Muestra seleccionada
Использовать в документе|Use in document|Використовувати в документі|Im Dokument verwenden|Utiliser dans le document|Usar en el documento
Добавить образец|Add sample|Додати зразок|Probe hinzufügen|Ajouter un échantillon|Añadir muestra
Язык шаблона|Template language|Мова шаблону|Sprache der Vorlage|Langue du modèle|Idioma de la plantilla
Название|Name|Назва|Name|Nom|Nombre
Например, мой почерк|For example, my handwriting|Наприклад, мій почерк|Zum Beispiel: Meine Handschrift|Par exemple, mon écriture|Por ejemplo, mi escritura
Знаки из текста|Characters from text|Знаки з тексту|Zeichen aus Text|Caractères tirés du texte|Caracteres del texto
По желанию вставьте текст для своего набора знаков|Optional: paste text to build a custom character set|За бажанням вставте текст для власного набору знаків|Optional: Text für einen eigenen Zeichensatz einfügen|Facultatif : collez un texte pour créer votre jeu de caractères|Opcional: pega texto para crear un conjunto de caracteres
Взять знаки из документа|Use characters from the document|Взяти знаки з документа|Zeichen aus dem Dokument übernehmen|Utiliser les caractères du document|Usar los caracteres del documento
Создать образец|Create sample|Створити зразок|Probe erstellen|Créer un échantillon|Crear muestra
Как заполнить лист|How to fill in the sheet|Як заповнити аркуш|So füllen Sie das Blatt aus|Comment remplir la feuille|Cómo rellenar la hoja
Разложите знаки по образцу.|Follow the sample layout.|Розташуйте знаки за зразком.|Ordnen Sie die Zeichen wie in der Vorlage an.|Disposez les caractères comme sur le modèle.|Coloca los caracteres como en la muestra.
Можно отвести по 2 × 2 тетрадные клетки на знак. Дополнительные рамки и подписи не нужны.|You can use 2 × 2 notebook squares per character. Extra borders and labels are unnecessary.|На знак можна відвести 2 × 2 клітинки зошита. Додаткові рамки й підписи не потрібні.|Pro Zeichen genügen 2 × 2 Karos. Zusätzliche Rahmen und Beschriftungen sind überflüssig.|Vous pouvez utiliser 2 × 2 carreaux par caractère. Les cadres et étiquettes supplémentaires sont inutiles.|Puedes usar 2 × 2 cuadros por carácter. No hacen falta bordes ni etiquetas adicionales.
Заполните лист тёмной ручкой.|Use a dark pen.|Заповніть аркуш темною ручкою.|Verwenden Sie einen dunklen Stift.|Utilisez un stylo foncé.|Usa un bolígrafo oscuro.
Оставляйте зазор между знаками. На печатном шаблоне пишите под подписями, ориентируясь на короткие отметки.|Leave a gap between characters. On a printed template, write below the labels and use the short marks as guides.|Залишайте проміжок між знаками. На друкованому шаблоні пишіть під підписами, орієнтуючись на короткі позначки.|Lassen Sie Platz zwischen den Zeichen. Schreiben Sie auf der Druckvorlage unter die Beschriftungen und nutzen Sie die kurzen Markierungen als Orientierung.|Espacez les caractères. Sur le modèle imprimé, écrivez sous les étiquettes en suivant les petits repères.|Deja espacio entre los caracteres. En la plantilla impresa, escribe debajo de las etiquetas y usa las marcas cortas como guía.
Снимите лист сверху.|Photograph the sheet from above.|Сфотографуйте аркуш згори.|Fotografieren Sie das Blatt von oben.|Photographiez la feuille de dessus.|Fotografía la hoja desde arriba.
Фото тетради можно загрузить целиком. Для печатного шаблона обрежьте фото по внешней рамке таблицы.|Upload the whole notebook photo. For a printed template, crop the photo to the outside border of the grid.|Фото зошита можна завантажити цілком. Для друкованого шаблону обріжте фото по зовнішньому краю таблиці.|Ein Heftfoto können Sie vollständig hochladen. Schneiden Sie Fotos einer Druckvorlage am äußeren Rand des Rasters zu.|Vous pouvez importer la photo entière du cahier. Pour un modèle imprimé, recadrez la photo sur le contour de la grille.|Puedes subir la foto completa del cuaderno. Si usas una plantilla impresa, recorta la foto por el borde exterior de la cuadrícula.
Печать пустого шаблона|Print blank template|Друк порожнього шаблону|Leere Vorlage drucken|Imprimer un modèle vierge|Imprimir plantilla en blanco
Лист шаблона|Template sheet|Аркуш шаблону|Vorlagenblatt|Feuille du modèle|Hoja de la plantilla
Фото заполненного листа|Photo of the completed sheet|Фото заповненого аркуша|Foto des ausgefüllten Blatts|Photo de la feuille remplie|Foto de la hoja rellenada
Тип образца|Sample type|Тип зразка|Probentyp|Type d’échantillon|Tipo de muestra
Фото тетрадного листа|Notebook photo|Фото аркуша зошита|Foto eines Heftblatts|Photo d’une feuille de cahier|Foto de una hoja de cuaderno
Печатный шаблон (обрезанный)|Printed template (cropped)|Друкований шаблон (обрізаний)|Druckvorlage (zugeschnitten)|Modèle imprimé (recadré)|Plantilla impresa (recortada)
Загрузить фото|Upload photo|Завантажити фото|Foto laden|Importer une photo|Subir foto
Удалить образец|Delete sample|Видалити зразок|Probe löschen|Supprimer l’échantillon|Eliminar muestra
Отмена|Cancel|Скасувати|Abbrechen|Annuler|Cancelar
Показать|Show|Показати|Anzeigen|Afficher|Mostrar
Пример заполнения|Filled-in example|Приклад заповнення|Ausgefülltes Beispiel|Exemple rempli|Ejemplo rellenado
Пустой шаблон|Blank template|Порожній шаблон|Leere Vorlage|Modèle vierge|Plantilla en blanco
Извлечённые знаки|Extracted characters|Виділені знаки|Extrahierte Zeichen|Caractères extraits|Caracteres extraídos
Серые знаки задают порядок клеток. Синие показывают, где писать от руки.|Gray labels show the order. Blue characters show where to write.|Сірі знаки задають порядок клітинок. Сині показують, де писати.|Graue Zeichen geben die Reihenfolge an. Blaue Zeichen zeigen, wo Sie schreiben.|Les signes gris indiquent l’ordre. Les signes bleus indiquent où écrire.|Los caracteres grises indican el orden. Los azules indican dónde escribir.
Фотографии тетради|Notebook photos|Фотографії зошита|Heftfotos|Photos du cahier|Fotos del cuaderno
Снимки чередуются в порядке списка.|Photos repeat in list order.|Знімки чергуються в порядку списку.|Die Fotos wiederholen sich in Listenreihenfolge.|Les photos se répètent dans l’ordre de la liste.|Las fotos se repiten en el orden de la lista.
Добавить снимки|Add photos|Додати знімки|Fotos hinzufügen|Ajouter des photos|Añadir fotos
Снимок для разметки|Photo to mark|Знімок для розмітки|Foto zum Markieren|Photo à repérer|Foto para marcar
Переместить выше|Move up|Перемістити вище|Nach oben|Monter|Subir
Переместить ниже|Move down|Перемістити нижче|Nach unten|Descendre|Bajar
Удалить|Remove|Видалити|Entfernen|Retirer|Quitar
Страницы на фотографии|Pages in the photo|Сторінки на фотографії|Seiten im Foto|Pages sur la photo|Páginas en la foto
Обе страницы|Both pages|Обидві сторінки|Beide Seiten|Les deux pages|Ambas páginas
Только левая|Left page only|Лише ліва|Nur die linke|Gauche uniquement|Solo la izquierda
Только правая|Right page only|Лише права|Nur die rechte|Droite uniquement|Solo la derecha
К предпросмотру|Back to preview|До попереднього перегляду|Zurück zur Vorschau|Retour à l’aperçu|Volver a la vista previa
Добавить фон|Add background|Додати тло|Hintergrund hinzufügen|Ajouter un fond|Añadir fondo
Убрать фон|Remove background|Прибрати тло|Hintergrund entfernen|Retirer le fond|Quitar fondo
Положение и чернила|Placement and ink|Розташування й чорнило|Position und Tinte|Position et encre|Posición y tinta
Насыщенность, %|Ink intensity, %|Насиченість, %|Tintenintensität, %|Intensité de l’encre, %|Intensidad de tinta, %
Начать со страницы|Start on page|Почати зі сторінки|Beginnen auf der Seite|Commencer par la page|Empezar en la página
Слева|Left|Ліворуч|Links|Gauche|Izquierda
Справа|Right|Праворуч|Rechts|Droite|Derecha
Привязать к клеткам и полям на фото|Align to grid and margins in photo|Прив’язати до клітинок і полів на фото|Am Raster und an den Rändern im Foto ausrichten|Aligner sur les carreaux et les marges de la photo|Alinear con la cuadrícula y los márgenes de la foto
Совместить текст с линиями тетради|Align text with notebook lines|Сумістити текст із лініями зошита|Text an Heftlinien ausrichten|Aligner le texte sur les lignes du cahier|Alinear texto con las líneas del cuaderno
Сдвиг текста вправо, %|Shift text right, %|Зсув тексту праворуч, %|Text nach rechts verschieben, %|Décaler le texte à droite, %|Desplazar texto a la derecha, %
Сдвиг текста вниз, %|Shift text down, %|Зсув тексту вниз, %|Text nach unten verschieben, %|Décaler le texte vers le bas, %|Desplazar texto hacia abajo, %
Масштаб по высоте, %|Vertical scale, %|Масштаб за висотою, %|Vertikaler Maßstab, %|Échelle verticale, %|Escala vertical, %
Разворот на фоне|Spread on background|Розворот на тлі|Doppelseite auf dem Hintergrund|Double page sur le fond|Doble página sobre el fondo
Масштаб, %|Scale, %|Масштаб, %|Maßstab, %|Échelle, %|Escala, %
Смещение по горизонтали, %|Horizontal offset, %|Горизонтальний зсув, %|Horizontaler Versatz, %|Décalage horizontal, %|Desplazamiento horizontal, %
Смещение по вертикали, %|Vertical offset, %|Вертикальний зсув, %|Vertikaler Versatz, %|Décalage vertical, %|Desplazamiento vertical, %
Готовые фотографии|Finished photos|Готові фотографії|Fertige Fotos|Photos finales|Fotos finales
Скачать текущую|Download current photo|Завантажити поточну|Aktuelles Foto herunterladen|Télécharger la photo actuelle|Descargar foto actual
Скачать все (ZIP)|Download all (ZIP)|Завантажити всі (ZIP)|Alle herunterladen (ZIP)|Tout télécharger (ZIP)|Descargar todas (ZIP)
Разметка и предпросмотр фотографии|Photo marking and preview|Розмітка й перегляд фотографії|Foto markieren und prüfen|Repérage et aperçu de la photo|Marcado y vista previa de la foto
Загрузите фото пустого разворота для разметки страниц.|Upload a photo of a blank spread to mark the pages.|Завантажте фото порожнього розвороту, щоб розмітити сторінки.|Laden Sie ein Foto einer leeren Doppelseite, um die Seiten zu markieren.|Importez une photo de la double page vierge pour repérer les pages.|Sube una foto de una doble página en blanco para marcar las páginas.
Убрать последнюю точку|Remove last point|Прибрати останню точку|Letzten Punkt entfernen|Retirer le dernier point|Quitar el último punto
Сбросить разметку|Reset points|Скинути розмітку|Markierungen zurücksetzen|Réinitialiser les repères|Restablecer los puntos
Предыдущая фотография|Previous photo|Попередня фотографія|Vorheriges Foto|Photo précédente|Foto anterior
Следующая фотография|Next photo|Наступна фотографія|Nächstes Foto|Photo suivante|Foto siguiente
Поправить разметку|Adjust points|Скоригувати розмітку|Markierungen anpassen|Ajuster les repères|Ajustar los puntos
Масштаб|Zoom|Масштаб|Zoom|Zoom|Zoom
Уменьшить масштаб|Zoom out|Зменшити масштаб|Verkleinern|Zoom arrière|Alejar
Увеличить масштаб|Zoom in|Збільшити масштаб|Vergrößern|Zoom avant|Acercar
Сбросить масштаб|Reset zoom|Скинути масштаб|Zoom zurücksetzen|Réinitialiser le zoom|Restablecer zoom
`;

const statusMessages = `
Лист {page} из {total} · {count} знаков|Sheet {page} of {total} · {count} characters|Аркуш {page} із {total} · знаків: {count}|Blatt {page} von {total} · {count} Zeichen|Feuille {page} sur {total} · {count} caractères|Hoja {page} de {total} · {count} caracteres
В документе: {samples}.|In use: {samples}.|У документі: {samples}.|In Verwendung: {samples}.|Dans le document : {samples}.|En uso: {samples}.
Загрузите фото, чтобы использовать образец в документе.|Upload a photo to use this sample in the document.|Завантажте фото, щоб використати зразок у документі.|Laden Sie ein Foto, um diese Probe im Dokument zu verwenden.|Importez une photo pour utiliser cet échantillon dans le document.|Sube una foto para usar esta muestra en el documento.
Активных образцов: {count}.|Active samples: {count}.|Активних зразків: {count}.|Aktive Proben: {count}.|Échantillons actifs : {count}.|Muestras activas: {count}.
Загрузите фото заполненного шаблона, чтобы писать своим почерком.|Upload the filled-in template to write in your own handwriting.|Завантажте фото заповненого шаблону, щоб писати своїм почерком.|Laden Sie ein Foto der ausgefüllten Vorlage, um in Ihrer Handschrift zu schreiben.|Importez le modèle rempli pour utiliser votre écriture.|Sube la plantilla rellenada para escribir con tu letra.
Шаблон «{label}»: столбцов {columns}, строк {rows}. Пишите с равным шагом.|{label} template: {columns} columns by {rows} rows. Keep the spacing even.|Шаблон «{label}»: стовпців {columns}, рядків {rows}. Пишіть із рівним кроком.|Vorlage „{label}“: {columns} Spalten und {rows} Zeilen. Schreiben Sie mit gleichmäßigem Abstand.|Modèle « {label} » : {columns} colonnes et {rows} lignes. Écrivez à intervalles réguliers.|Plantilla «{label}»: {columns} columnas por {rows} filas. Mantén el mismo espaciado.
Знаков в образце: {count} из {total}.|Sample characters: {count} of {total}.|Знаків у зразку: {count} із {total}.|Zeichen in der Probe: {count} von {total}.|Caractères de l’échantillon : {count} sur {total}.|Caracteres en la muestra: {count} de {total}.
Библиотека доступна в этом окне. Сохраните резервную копию перед закрытием.|The library is available in this window. Save a backup before closing it.|Бібліотека доступна в цьому вікні. Збережіть резервну копію перед закриттям.|Die Bibliothek ist in diesem Fenster verfügbar. Sichern Sie sie vor dem Schließen.|La bibliothèque est disponible dans cette fenêtre. Sauvegardez-la avant de fermer.|La biblioteca está disponible en esta ventana. Guarda una copia antes de cerrarla.
Хранилище библиотеки недоступно. Изменения останутся в этом окне.|Library storage is unavailable. Changes will stay in this window.|Сховище бібліотеки недоступне. Зміни залишаться в цьому вікні.|Der Bibliotheksspeicher ist nicht verfügbar. Änderungen bleiben in diesem Fenster.|Le stockage de la bibliothèque est indisponible. Les modifications resteront dans cette fenêtre.|El almacenamiento de la biblioteca no está disponible. Los cambios se quedarán en esta ventana.
Не удалось загрузить библиотеку почерков.|Could not load the handwriting library.|Не вдалося завантажити бібліотеку почерків.|Handschriftbibliothek konnte nicht geladen werden.|Impossible de charger la bibliothèque d’écritures.|No se pudo cargar la biblioteca de escritura.
Не удалось найти ряды знаков. Проверьте сетку {columns} × {rows} и попробуйте снимок прямо сверху.|Could not find the rows. Check the {columns} × {rows} grid and try a photo taken straight from above.|Не вдалося знайти ряди знаків. Перевірте сітку {columns} × {rows} і спробуйте знімок прямо згори.|Zeichenreihen nicht gefunden. Prüfen Sie das Raster {columns} × {rows} und fotografieren Sie das Blatt von oben.|Rangées introuvables. Vérifiez la grille {columns} × {rows} et prenez la photo bien à la verticale.|No se encontraron las filas. Comprueba la cuadrícula de {columns} × {rows} y toma la foto desde arriba.
Синие знаки показывают порядок и расположение. Серые клетки в конце оставьте пустыми.|Blue characters show the order and placement. Leave the gray cells blank.|Сині знаки показують порядок і розташування. Сірі клітинки в кінці залиште порожніми.|Blaue Zeichen zeigen Reihenfolge und Position. Lassen Sie graue Felder frei.|Les signes bleus indiquent l’ordre et la position. Laissez les cases grises vides.|Los caracteres azules muestran el orden y la posición. Deja vacías las casillas grises.
Впишите знаки по подписям. Для загрузки сфотографируйте всю таблицу в пределах внешней рамки.|Write the labeled characters. For upload, photograph the whole grid within its outer border.|Впишіть знаки за підписами. Для завантаження сфотографуйте всю таблицю в межах зовнішньої рамки.|Schreiben Sie die beschrifteten Zeichen. Fotografieren Sie das gesamte Raster bis zum äußeren Rand.|Écrivez les caractères indiqués. Pour l’importation, photographiez toute la grille jusqu’à son contour.|Escribe los caracteres indicados. Para subirlos, fotografía toda la cuadrícula dentro del borde exterior.
Сверьте извлечённые знаки с подписями. Для пропусков Scriptor использует другие активные образцы или шрифт.|Check the extracted characters against the labels. Scriptor fills gaps with other active samples or a font.|Звірте виділені знаки з підписами. Для пропусків Scriptor використовує інші активні зразки або шрифт.|Vergleichen Sie die extrahierten Zeichen mit den Beschriftungen. Fehlende Zeichen ergänzt Scriptor aus anderen aktiven Proben oder mit einer Schriftart.|Comparez les caractères extraits aux étiquettes. Scriptor complète les manques avec d’autres échantillons actifs ou une police.|Compara los caracteres extraídos con las etiquetas. Scriptor completa los que faltan con otras muestras activas o una fuente.
Напишите каждый знак ниже подписи. Короткие отметки показывают базовую линию.|Write each character below its label. The short marks show the baseline.|Напишіть кожен знак під підписом. Короткі позначки вказують базову лінію.|Schreiben Sie jedes Zeichen unter seine Beschriftung. Die kurzen Markierungen zeigen die Grundlinie.|Écrivez chaque signe sous son étiquette. Les petits repères indiquent la ligne de base.|Escribe cada carácter debajo de su etiqueta. Las marcas cortas indican la línea base.
Словарь переносов недоступен. Перезапустите Scriptor.|Hyphenation dictionary unavailable. Restart Scriptor.|Словник переносів недоступний. Перезапустіть Scriptor.|Trennwörterbuch nicht verfügbar. Starten Sie Scriptor neu.|Dictionnaire de césure indisponible. Redémarrez Scriptor.|Diccionario de separación no disponible. Reinicia Scriptor.
Шаг по клеткам: {pitch} мм.|Grid spacing: {pitch} mm.|Крок за клітинками: {pitch} мм.|Rasterabstand: {pitch} mm.|Pas de la grille : {pitch} mm.|Paso de cuadrícula: {pitch} mm.
Листов: {count}|Pages: {count}|Аркушів: {count}|Seiten: {count}|Pages : {count}|Páginas: {count}
Файл копии слишком большой.|The backup file is too large.|Файл копії завеликий.|Die Sicherungsdatei ist zu groß.|Le fichier de sauvegarde est trop volumineux.|El archivo de copia es demasiado grande.
Выберите резервную копию Scriptor.|Choose a Scriptor backup.|Виберіть резервну копію Scriptor.|Wählen Sie eine Scriptor-Sicherung.|Sélectionnez une sauvegarde Scriptor.|Selecciona una copia de seguridad de Scriptor.
Черновик и библиотека почерков восстановлены.|Draft and handwriting library restored.|Чернетку й бібліотеку почерків відновлено.|Entwurf und Handschriftbibliothek wiederhergestellt.|Brouillon et bibliothèque d’écritures restaurés.|Borrador y biblioteca de escritura restaurados.
Неверный формат резервной копии.|Invalid backup format.|Неправильний формат резервної копії.|Ungültiges Sicherungsformat.|Format de sauvegarde non valide.|Formato de copia no válido.
Не удалось восстановить копию.|Could not restore the backup.|Не вдалося відновити копію.|Sicherung konnte nicht wiederhergestellt werden.|Impossible de restaurer la sauvegarde.|No se pudo restaurar la copia.
В копии нет библиотеки почерков.|The backup contains no handwriting library.|У копії немає бібліотеки почерків.|Die Sicherung enthält keine Handschriftbibliothek.|La sauvegarde ne contient aucune bibliothèque d’écritures.|La copia no contiene una biblioteca de escritura.
Некорректный образец в библиотеке.|Invalid sample in the library.|Некоректний зразок у бібліотеці.|Ungültige Probe in der Bibliothek.|Échantillon non valide dans la bibliothèque.|Muestra no válida en la biblioteca.
Некорректный знак в образце почерка.|Invalid character in the handwriting sample.|Некоректний знак у зразку почерку.|Ungültiges Zeichen in der Handschriftprobe.|Caractère non valide dans l’échantillon.|Carácter no válido en la muestra de escritura.
Основной|Main|Основний|Hauptprobe|Principal|Principal
Другой язык · свой набор|Other language · custom set|Інша мова · власний набір|Andere Sprache · eigener Zeichensatz|Autre langue · jeu personnalisé|Otro idioma · conjunto personalizado
Latina · Латынь|Latina · Latin|Latina · Латина|Latina · Latein|Latina · Latin|Latina · Latín
Ἑλληνική · Древнегреческий|Ἑλληνική · Ancient Greek|Ἑλληνική · Давньогрецька|Ἑλληνική · Altgriechisch|Ἑλληνική · Grec ancien|Ἑλληνική · Griego antiguo
Монгол · кириллица|Монгол · Cyrillic|Монгол · кирилиця|Монгол · Kyrillisch|Монгол · Cyrillique|Монгол · Cirílico
Образец {number}|Sample {number}|Зразок {number}|Probe {number}|Échantillon {number}|Muestra {number}
На этом языке уже есть образец с таким названием.|A sample with this name already exists for this language.|Для цієї мови вже є зразок із такою назвою.|Für diese Sprache gibt es bereits eine Probe mit diesem Namen.|Un échantillon porte déjà ce nom pour cette langue.|Ya existe una muestra con este nombre para este idioma.
Укажите текст с набором до 2000 знаков или слов длиной до 100 символов.|Enter up to 2,000 characters or words, with at most 100 characters per word.|Укажіть до 2000 знаків або слів завдовжки до 100 символів.|Geben Sie bis zu 2.000 Zeichen oder Wörter mit höchstens 100 Zeichen pro Wort ein.|Saisissez jusqu’à 2 000 caractères ou mots, avec 100 caractères maximum par mot.|Introduce hasta 2000 caracteres o palabras de hasta 100 caracteres cada una.
Удалить образец «{name}»?|Delete the “{name}” sample?|Видалити зразок «{name}»?|Probe „{name}“ löschen?|Supprimer l’échantillon « {name} » ?|¿Eliminar la muestra «{name}»?
Образец удалён.|Sample deleted.|Зразок видалено.|Probe gelöscht.|L’échantillon a été supprimé.|Muestra eliminada.
Не удалось удалить образец.|Could not delete the sample.|Не вдалося видалити зразок.|Die Probe konnte nicht gelöscht werden.|Impossible de supprimer l’échantillon.|No se pudo eliminar la muestra.
Выделяем знаки на снимке…|Extracting characters from the photo…|Виділяємо знаки зі знімка…|Zeichen werden aus dem Foto extrahiert…|Extraction des caractères de la photo…|Extrayendo caracteres de la foto…
Знаки не найдены. Проверьте обрезку и контраст снимка.|No characters found. Check the crop and contrast.|Знаки не знайдено. Перевірте обрізання й контраст знімка.|Keine Zeichen gefunden. Prüfen Sie Bildausschnitt und Kontrast.|Aucun caractère trouvé. Vérifiez le cadrage et le contraste.|No se encontraron caracteres. Comprueba el recorte y el contraste.
Не удалось открыть образец.|Could not open the sample.|Не вдалося відкрити зразок.|Probe konnte nicht geöffnet werden.|Impossible d’ouvrir l’échantillon.|No se pudo abrir la muestra.
Настройки листа|Page settings|Налаштування аркуша|Seiteneinstellungen|Mise en page|Configuración de página
Введите текст или вставьте таблицу в поле.|Type text or paste a table into the field.|Введіть текст або вставте таблицю в поле.|Geben Sie Text ein oder fügen Sie eine Tabelle in das Feld ein.|Saisissez du texte ou collez un tableau dans le champ.|Escribe texto o pega una tabla en el campo.
Не удалось сохранить резервную копию.|Could not save the backup.|Не вдалося зберегти резервну копію.|Die Sicherung konnte nicht gespeichert werden.|Impossible d’enregistrer la sauvegarde.|No se pudo guardar la copia de seguridad.
верхний левый угол|the top-left corner|верхній лівий кут|die obere linke Ecke|le coin supérieur gauche|la esquina superior izquierda
верх корешка|the top of the spine|верх корінця|den oberen Punkt des Falzes|le haut de la reliure|la parte superior del lomo
верхний правый угол|the top-right corner|верхній правий кут|die obere rechte Ecke|le coin supérieur droit|la esquina superior derecha
нижний правый угол|the bottom-right corner|нижній правий кут|die untere rechte Ecke|le coin inférieur droit|la esquina inferior derecha
низ корешка|the bottom of the spine|низ корінця|den unteren Punkt des Falzes|le bas de la reliure|la parte inferior del lomo
нижний левый угол|the bottom-left corner|нижній лівий кут|die untere linke Ecke|le coin inférieur gauche|la esquina inferior izquierda
Точка {point} из {count}. Отметьте {corner}.|Point {point} of {count}. Mark {corner}.|Точка {point} із {count}. Позначте {corner}.|Punkt {point} von {count}. Markieren Sie {corner}.|Point {point} sur {count}. Marquez {corner}.|Punto {point} de {count}. Marca {corner}.
Осталось разметить снимков: {count}.|Photos left to mark: {count}.|Залишилося розмітити знімків: {count}.|Noch zu markierende Fotos: {count}.|Photos restant à repérer : {count}.|Fotos pendientes de marcar: {count}.
Все точки отмечены.|All points marked.|Усі точки позначено.|Alle Punkte sind markiert.|Tous les points sont marqués.|Todos los puntos están marcados.
Проверьте порядок углов. Уберите последнюю точку или начните заново.|Check the order of the corners. Remove the last point or start again.|Перевірте порядок кутів. Приберіть останню точку або почніть спочатку.|Prüfen Sie die Reihenfolge der Ecken. Entfernen Sie den letzten Punkt oder beginnen Sie neu.|Vérifiez l’ordre des coins. Retirez le dernier point ou recommencez.|Comprueba el orden de las esquinas. Quita el último punto o vuelve a empezar.
Открываем снимок…|Opening photo…|Відкриваємо знімок…|Foto wird geöffnet…|Ouverture de la photo…|Abriendo la foto…
Не удалось открыть снимок. Попробуйте файл JPG, PNG или WebP.|Could not open the photo. Try a JPG, PNG, or WebP file.|Не вдалося відкрити знімок. Спробуйте файл JPG, PNG або WebP.|Foto konnte nicht geöffnet werden. Versuchen Sie eine JPG-, PNG- oder WebP-Datei.|Impossible d’ouvrir la photo. Essayez un fichier JPG, PNG ou WebP.|No se pudo abrir la foto. Prueba con un archivo JPG, PNG o WebP.
Фотографий: {count}|Photos: {count}|Фотографій: {count}|Fotos: {count}|Photos : {count}|Fotos: {count}
строки найдены|lines detected|рядки знайдено|Linien erkannt|lignes détectées|líneas detectadas
шаг из редактора|using editor spacing|крок із редактора|Zeilenabstand aus Editor|interligne de l’éditeur|interlineado del editor
красное поле найдено|red margin detected|червоне поле знайдено|roter Rand erkannt|marge rouge détectée|margen rojo detectado
поле из редактора|using editor margin|поле з редактора|Rand aus Editor|marge de l’éditeur|margen del editor
Готовим фото {page} из {total}…|Preparing photo {page} of {total}…|Готуємо фото {page} із {total}…|Foto {page} von {total} wird vorbereitet…|Préparation de la photo {page} sur {total}…|Preparando la foto {page} de {total}…
Готово фотографий: {count}.|Photos ready: {count}.|Готових фотографій: {count}.|Fertige Fotos: {count}.|Photos prêtes : {count}.|Fotos listas: {count}.
Фотография готова.|The photo is ready.|Фотографія готова.|Das Foto ist fertig.|La photo est prête.|La foto está lista.
Не удалось сохранить фотографию.|Could not save the photo.|Не вдалося зберегти фотографію.|Foto konnte nicht gespeichert werden.|Impossible d’enregistrer la photo.|No se pudo guardar la foto.
Для одного ZIP слишком много фотографий.|Too many photos for one ZIP file.|Забагато фотографій для одного ZIP.|Zu viele Fotos für eine ZIP-Datei.|Trop de photos pour un seul fichier ZIP.|Hay demasiadas fotos para un solo ZIP.
Фотографии не помещаются в один ZIP.|The photos are too large for one ZIP file.|Фотографії не вміщуються в один ZIP.|Die Fotos sind zu groß für eine ZIP-Datei.|Les photos sont trop volumineuses pour un seul fichier ZIP.|Las fotos son demasiado grandes para un solo ZIP.
Не удалось сохранить фотографии.|Could not save the photos.|Не вдалося зберегти фотографії.|Fotos konnten nicht gespeichert werden.|Impossible d’enregistrer les photos.|No se pudieron guardar las fotos.
`;

const uiText = new Map((interfaceMessages + statusMessages).trim().split(/\r?\n/u)
    .filter(Boolean).map(row => {
        const [source, ...translations] = row.split("|");
        return [source, [source, ...translations]];
    }));
const languageIds = [...baseUiLanguages.keys()];
const languageKey = "scriptor-ui-language";
const statusBindings = new Map();
let currentLocale = "en";

function uiLocaleFromTag(tag) {
    const [base, ...parts] = tag.trim().toLowerCase().split(/[-_]/u);
    if (base === "zh") {
        if (parts.includes("hans") || parts.includes("chs")) return "zh-Hans";
        if (parts.some(part => ["hant", "cht", "tw", "hk", "mo"].includes(part))) return "zh-Hant";
        return "zh-Hans";
    }
    return ({iw: "he", in: "id", tl: "fil", nb: "no", nn: "no"})[base] || base;
}

function preferredUiLocale(preferences) {
    return preferences.map(uiLocaleFromTag).find(id => uiLanguages.has(id)) || "en";
}

function systemUiLocale() {
    const desktop = document.querySelector('meta[name="scriptor-system-languages"]')?.content.trim();
    return preferredUiLocale(desktop ? desktop.split(/\s+/u) : navigator.languages || [navigator.language]);
}

function t(source, values = {}) {
    const choices = uiText.get(source);
    const text = expandedLocales[currentLocale]?.messages[source] ??
        choices?.[languageIds.indexOf(currentLocale)] ?? choices?.[1] ?? source;
    return text.replace(/\{(\w+)\}/gu, (match, key) =>
        Object.hasOwn(values, key) ? values[key] : match);
}

function setUiMessage(element, source, values = {}) {
    if (source) statusBindings.set(element, {source, values});
    else statusBindings.delete(element);
    element.textContent = source ? t(source, values) : "";
}

const staticBindings = [];
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
for (let node; (node = walker.nextNode());) {
    const source = node.data.trim();
    if (uiText.has(source)) {
        const target = node;
        const original = node.data;
        staticBindings.push(() => { target.data = original.replace(source, t(source)); });
    }
}
for (const element of document.querySelectorAll("[aria-label], [placeholder], [title]")) {
    for (const attribute of ["aria-label", "placeholder", "title"]) {
        const source = element.getAttribute(attribute);
        if (uiText.has(source)) staticBindings.push(() => element.setAttribute(attribute, t(source)));
    }
}
const localePicker = document.getElementById("ui-language");
let languagePreference = "";
try { languagePreference = localStorage.getItem(languageKey) || ""; } catch {}
if (!uiLanguages.has(languagePreference)) languagePreference = "";

function applyUiLocale() {
    currentLocale = languagePreference || systemUiLocale();
    document.documentElement.lang = currentLocale;
    document.documentElement.dir = rtlUiLanguages.has(currentLocale) ? "rtl" : "ltr";
    staticBindings.forEach(update => update());
    const options = [new Option(`${t("Как в системе")} · ${uiLanguages.get(systemUiLocale())}`, "")];
    for (const [id, label] of uiLanguages) options.push(new Option(label, id));
    localePicker.replaceChildren(...options);
    localePicker.value = languagePreference;
    for (const [element, {source, values}] of statusBindings) element.textContent = t(source, values);
    document.dispatchEvent(new Event("scriptor-languagechange"));
}

localePicker.addEventListener("change", () => {
    languagePreference = localePicker.value;
    try { localStorage.setItem(languageKey, languagePreference); } catch {}
    applyUiLocale();
});
window.addEventListener("languagechange", () => {
    if (!languagePreference) applyUiLocale();
});
applyUiLocale();
