# Requerimientos del producto --- NEXUS Business Management Platform

**Versión:** 1.0\
**Fecha:** 03 de diciembre de 2026\
**Tipo de solución:** Plataforma web empresarial SaaS, modular y
multiempresa

------------------------------------------------------------------------

## 1. Propósito

Definir los requerimientos funcionales y no funcionales para construir
una plataforma web que centralice la gestión administrativa, automatice
procesos, controle recursos y facilite la toma de decisiones mediante
indicadores y analítica empresarial.

## 2. Visión y objetivos

La plataforma deberá:

-   Centralizar información y operaciones administrativas de una
    organización.
-   Estandarizar solicitudes, aprobaciones y seguimiento de actividades.
-   Proporcionar trazabilidad de las operaciones y sus responsables.
-   Facilitar el control de gastos, presupuestos, compras, inventarios,
    activos y documentos.
-   Automatizar tareas repetitivas y notificaciones.
-   Ofrecer indicadores oportunos para la gestión ejecutiva.
-   Permitir que distintas empresas utilicen el servicio manteniendo sus
    datos aislados.
-   Evolucionar mediante módulos configurables e integraciones.

## 3. Alcance del producto

### 3.1 Incluido en la visión del producto

1.  Administración de empresas y suscripciones.
2.  Usuarios, roles, permisos y estructura organizacional.
3.  Dashboard ejecutivo.
4.  Gestión de solicitudes y aprobaciones.
5.  Compras y proveedores.
6.  Inventarios y activos.
7.  Gastos y presupuestos administrativos.
8.  Gestión documental.
9.  Tareas y actividades.
10. Automatización de procesos.
11. Notificaciones.
12. Reportes, indicadores y analítica.
13. Asistente de inteligencia artificial.
14. Auditoría e integraciones.

### 3.2 Fuera del alcance inicial

Salvo que se apruebe expresamente en una fase posterior, el MVP no
incluirá:

-   Contabilidad general y libros contables.
-   Planillas y cálculo de remuneraciones.
-   Facturación electrónica propia.
-   Gestión tributaria integral.
-   ERP de producción o manufactura.
-   CRM comercial avanzado.
-   Aplicación móvil nativa.
-   Automatización autónoma de decisiones financieras o de personal.

La plataforma podrá integrarse con soluciones especializadas para cubrir
estas necesidades.

## 4. Actores y perfiles

  -----------------------------------------------------------------------
  Código                  Actor                   Responsabilidad
                                                  principal
  ----------------------- ----------------------- -----------------------
  ACT-01                  Superadministrador SaaS Administra la
                                                  plataforma, empresas,
                                                  planes y parámetros
                                                  globales.

  ACT-02                  Administrador           Configura la
                          empresarial             organización, usuarios,
                                                  módulos y parámetros de
                                                  su empresa.

  ACT-03                  Gerente general         Consulta indicadores y
                                                  supervisa el desempeño
                                                  empresarial.

  ACT-04                  Jefe de área            Gestiona solicitudes,
                                                  actividades y
                                                  aprobaciones de su
                                                  área.

  ACT-05                  Analista administrativo Registra, valida y hace
                                                  seguimiento a
                                                  operaciones.

  ACT-06                  Colaborador             Registra solicitudes y
                                                  consulta sus propias
                                                  operaciones.

  ACT-07                  Responsable de compras  Gestiona cotizaciones,
                                                  proveedores y órdenes
                                                  de compra.

  ACT-08                  Responsable de almacén  Registra movimientos,
                                                  existencias y activos.

  ACT-09                  Responsable financiero  Controla gastos,
                                                  presupuestos y
                                                  rendiciones.

  ACT-10                  Auditor                 Consulta información y
                                                  evidencias según
                                                  permisos de auditoría.
  -----------------------------------------------------------------------

Los permisos deberán poder combinarse por rol, empresa, área, módulo y
tipo de operación.

## 5. Requerimientos funcionales

Prioridades sugeridas:

-   **P0 --- Crítico:** indispensable para el MVP o para la seguridad de
    la solución.
-   **P1 --- Alto:** necesario para la primera versión comercial.
-   **P2 --- Medio:** ampliación funcional posterior.
-   **P3 --- Futuro:** capacidad avanzada o de evolución.

### RF-001. Administración de empresas y multiempresa

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-001.01               El sistema deberá       P0
                          permitir registrar una  
                          empresa con razón       
                          social, nombre          
                          comercial,              
                          identificador           
                          tributario, país,       
                          dirección, moneda y     
                          zona horaria.           

  RF-001.02               El sistema deberá       P0
                          permitir activar,       
                          suspender y desactivar  
                          empresas.               

  RF-001.03               El sistema deberá       P0
                          mantener aislados los   
                          datos de cada empresa.  

  RF-001.04               El sistema deberá       P1
                          permitir configurar     
                          módulos habilitados por 
                          empresa.                

  RF-001.05               El sistema deberá       P1
                          permitir configurar     
                          parámetros generales    
                          por empresa.            

  RF-001.06               El sistema deberá       P1
                          registrar el plan       
                          contratado, vigencia y  
                          estado de la            
                          suscripción.            

  RF-001.07               El sistema deberá       P2
                          permitir consultar el   
                          consumo de usuarios,    
                          almacenamiento y        
                          funcionalidades         
                          contratadas.            
  -----------------------------------------------------------------------

### RF-002. Usuarios, roles y permisos

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-002.01               El administrador        P0
                          empresarial deberá      
                          poder crear, editar,    
                          activar y desactivar    
                          usuarios.               

  RF-002.02               El sistema deberá       P0
                          permitir invitar        
                          usuarios mediante       
                          correo electrónico.     

  RF-002.03               El sistema deberá       P0
                          permitir asignar uno o  
                          varios roles a un       
                          usuario.                

  RF-002.04               El sistema deberá       P0
                          permitir configurar     
                          permisos de consulta,   
                          creación, edición,      
                          aprobación y            
                          eliminación.            

  RF-002.05               El sistema deberá       P1
                          permitir asociar        
                          usuarios a áreas,       
                          departamentos y cargos. 

  RF-002.06               El sistema deberá       P0
                          permitir restringir el  
                          acceso a registros      
                          según empresa y área.   

  RF-002.07               El sistema deberá       P0
                          permitir bloquear       
                          sesiones y revocar      
                          accesos.                

  RF-002.08               El sistema deberá       P1
                          permitir consultar el   
                          historial de actividad  
                          de cada usuario, según  
                          permisos.               
  -----------------------------------------------------------------------

### RF-003. Estructura organizacional

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-003.01               El sistema deberá       P1
                          permitir registrar      
                          áreas y departamentos.  

  RF-003.02               El sistema deberá       P1
                          permitir definir        
                          responsables y          
                          jefaturas por área.     

  RF-003.03               El sistema deberá       P1
                          permitir establecer     
                          relaciones jerárquicas  
                          entre áreas y cargos.   

  RF-003.04               El sistema deberá       P1
                          utilizar la estructura  
                          organizacional para     
                          determinar responsables 
                          y rutas de aprobación.  
  -----------------------------------------------------------------------

### RF-004. Dashboard ejecutivo

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-004.01               El sistema deberá       P0
                          presentar un dashboard  
                          de acuerdo con el rol   
                          del usuario.            

  RF-004.02               El dashboard deberá     P0
                          mostrar solicitudes     
                          pendientes, aprobadas,  
                          rechazadas y vencidas.  

  RF-004.03               El dashboard deberá     P1
                          mostrar indicadores de  
                          gastos y presupuesto    
                          cuando el módulo esté   
                          habilitado.             

  RF-004.04               El dashboard deberá     P1
                          mostrar indicadores de  
                          compras e inventario    
                          cuando corresponda.     

  RF-004.05               El sistema deberá       P1
                          permitir filtrar        
                          indicadores por         
                          periodo, área y estado. 

  RF-004.06               El sistema deberá       P1
                          permitir navegar desde  
                          un indicador hasta los  
                          registros que lo        
                          componen, respetando    
                          los permisos.           

  RF-004.07               El sistema deberá       P1
                          mostrar la fecha y hora 
                          de última actualización 
                          de los indicadores.     
  -----------------------------------------------------------------------

### RF-005. Solicitudes y aprobaciones

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-005.01               El colaborador deberá   P0
                          poder registrar         
                          solicitudes mediante    
                          formularios             
                          configurados.           

  RF-005.02               El sistema deberá       P0
                          permitir definir tipos  
                          de solicitud, campos    
                          obligatorios y          
                          documentos adjuntos.    

  RF-005.03               El sistema deberá       P0
                          asignar un código único 
                          a cada solicitud.       

  RF-005.04               El sistema deberá       P0
                          permitir definir flujos 
                          de aprobación de uno o  
                          varios niveles.         

  RF-005.05               El sistema deberá       P1
                          asignar aprobadores     
                          según reglas, área,     
                          monto o tipo de         
                          solicitud.              

  RF-005.06               El aprobador deberá     P0
                          poder aprobar, rechazar 
                          u observar una          
                          solicitud, registrando  
                          comentarios.            

  RF-005.07               El sistema deberá       P1
                          permitir devolver una   
                          solicitud para          
                          subsanación.            

  RF-005.08               El solicitante deberá   P0
                          poder consultar el      
                          estado y el historial   
                          de su solicitud.        

  RF-005.09               El sistema deberá       P0
                          registrar fechas,       
                          responsables y          
                          decisiones de cada      
                          etapa.                  

  RF-005.10               El sistema deberá       P1
                          permitir configurar     
                          plazos y alertas de     
                          vencimiento.            

  RF-005.11               El sistema deberá       P0
                          impedir que un usuario  
                          apruebe una operación   
                          cuando no tenga el      
                          permiso                 
                          correspondiente.        
  -----------------------------------------------------------------------

Estados sugeridos: Borrador, Enviada, En revisión, Observada, Aprobada,
Rechazada, Cancelada y Cerrada.

### RF-006. Compras y proveedores

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-006.01               El sistema deberá       P1
                          permitir registrar y    
                          mantener proveedores.   

  RF-006.02               El sistema deberá       P1
                          permitir registrar      
                          solicitudes de compra   
                          asociadas a un área y   
                          centro de costo.        

  RF-006.03               El sistema deberá       P1
                          permitir registrar      
                          productos o servicios   
                          solicitados, cantidades 
                          y justificación.        

  RF-006.04               El sistema deberá       P2
                          permitir solicitar y    
                          registrar cotizaciones  
                          de proveedores.         

  RF-006.05               El sistema deberá       P2
                          permitir comparar       
                          cotizaciones por        
                          precio, plazo y         
                          condiciones.            

  RF-006.06               El sistema deberá       P1
                          permitir generar        
                          órdenes de compra a     
                          partir de solicitudes   
                          aprobadas.              

  RF-006.07               El sistema deberá       P2
                          permitir registrar      
                          recepciones parciales o 
                          completas.              

  RF-006.08               El sistema deberá       P2
                          mantener el historial   
                          de compras por          
                          proveedor, área y       
                          periodo.                

  RF-006.09               El sistema deberá       P1
                          permitir adjuntar       
                          cotizaciones, órdenes y 
                          comprobantes.           
  -----------------------------------------------------------------------

### RF-007. Inventarios y activos

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-007.01               El sistema deberá       P2
                          permitir registrar      
                          almacenes y             
                          ubicaciones.            

  RF-007.02               El sistema deberá       P2
                          permitir mantener un    
                          catálogo de productos y 
                          materiales.             

  RF-007.03               El sistema deberá       P2
                          registrar entradas,     
                          salidas, transferencias 
                          y ajustes de            
                          inventario.             

  RF-007.04               El sistema deberá       P2
                          calcular existencias    
                          según movimientos       
                          registrados.            

  RF-007.05               El sistema deberá       P2
                          permitir configurar     
                          niveles mínimos y       
                          máximos de stock.       

  RF-007.06               El sistema deberá       P2
                          generar alertas por     
                          stock mínimo.           

  RF-007.07               El sistema deberá       P2
                          permitir registrar      
                          activos, códigos,       
                          ubicación y responsable 
                          asignado.               

  RF-007.08               El sistema deberá       P2
                          permitir registrar      
                          mantenimientos y        
                          cambios de asignación   
                          de activos.             

  RF-007.09               El sistema deberá       P2
                          mantener trazabilidad   
                          de movimientos y        
                          responsables.           
  -----------------------------------------------------------------------

### RF-008. Gastos, rendiciones y presupuestos

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-008.01               El sistema deberá       P1
                          permitir registrar      
                          categorías y tipos de   
                          gasto.                  

  RF-008.02               El sistema deberá       P1
                          permitir registrar      
                          gastos con fecha,       
                          importe, moneda, área y 
                          centro de costo.        

  RF-008.03               El sistema deberá       P1
                          permitir adjuntar       
                          comprobantes y          
                          documentos de sustento. 

  RF-008.04               El sistema deberá       P2
                          permitir registrar      
                          rendiciones de gastos   
                          de colaboradores.       

  RF-008.05               El sistema deberá       P2
                          permitir configurar     
                          presupuestos por        
                          periodo, área y         
                          categoría.              

  RF-008.06               El sistema deberá       P2
                          comparar gastos         
                          ejecutados contra       
                          presupuestos aprobados. 

  RF-008.07               El sistema deberá       P2
                          alertar sobre           
                          desviaciones            
                          presupuestarias según   
                          umbrales configurables. 

  RF-008.08               El sistema deberá       P1
                          mantener el historial   
                          de modificaciones y     
                          aprobaciones de gastos. 
  -----------------------------------------------------------------------

Este módulo constituye control administrativo y presupuestario; no
reemplaza un sistema contable.

### RF-009. Gestión documental

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-009.01               El sistema deberá       P1
                          permitir cargar         
                          documentos y asociarlos 
                          a empresas, áreas,      
                          solicitudes y           
                          operaciones.            

  RF-009.02               El sistema deberá       P1
                          permitir clasificar     
                          documentos mediante     
                          categorías y etiquetas. 

  RF-009.03               El sistema deberá       P1
                          permitir consultar y    
                          descargar documentos    
                          según permisos.         

  RF-009.04               El sistema deberá       P1
                          conservar metadatos de  
                          autor, fecha de carga y 
                          versión.                

  RF-009.05               El sistema deberá       P2
                          permitir registrar      
                          fechas de vencimiento   
                          documental.             

  RF-009.06               El sistema deberá       P2
                          generar alertas de      
                          vencimiento.            

  RF-009.07               El sistema deberá       P0
                          controlar el acceso a   
                          documentos sensibles.   

  RF-009.08               El sistema deberá       P1
                          mantener trazabilidad   
                          de las acciones         
                          realizadas sobre        
                          documentos.             
  -----------------------------------------------------------------------

### RF-010. Tareas y actividades

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-010.01               El sistema deberá       P1
                          permitir crear tareas y 
                          asignarlas a usuarios o 
                          áreas.                  

  RF-010.02               Cada tarea deberá       P1
                          permitir definir        
                          descripción, prioridad, 
                          responsable y fecha     
                          límite.                 

  RF-010.03               El sistema deberá       P1
                          permitir actualizar el  
                          estado y registrar      
                          comentarios.            

  RF-010.04               El sistema deberá       P1
                          permitir asociar tareas 
                          a solicitudes y         
                          procesos.               

  RF-010.05               El sistema deberá       P1
                          mostrar tareas          
                          pendientes, vencidas y  
                          completadas.            

  RF-010.06               El sistema deberá       P2
                          notificar asignaciones  
                          y vencimientos.         
  -----------------------------------------------------------------------

### RF-011. Automatización de procesos

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-011.01               El sistema deberá       P2
                          permitir configurar     
                          reglas de               
                          automatización para     
                          eventos de negocio.     

  RF-011.02               El sistema deberá       P2
                          permitir definir        
                          condiciones y acciones  
                          para cada regla.        

  RF-011.03               El sistema deberá       P2
                          permitir iniciar flujos 
                          al crear o actualizar   
                          registros.              

  RF-011.04               El sistema deberá       P2
                          permitir ejecutar       
                          notificaciones y        
                          asignaciones            
                          automáticas.            

  RF-011.05               El sistema deberá       P2
                          registrar ejecuciones   
                          exitosas y fallidas.    

  RF-011.06               El administrador        P2
                          autorizado deberá poder 
                          activar, desactivar y   
                          consultar reglas.       

  RF-011.07               El sistema deberá       P2
                          controlar reintentos y  
                          evitar ejecuciones      
                          duplicadas cuando       
                          corresponda.            
  -----------------------------------------------------------------------

### RF-012. Notificaciones

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-012.01               El sistema deberá       P0
                          disponer de un centro   
                          de notificaciones.      

  RF-012.02               El sistema deberá       P1
                          notificar eventos       
                          relevantes según rol y  
                          preferencias.           

  RF-012.03               El sistema deberá       P1
                          permitir notificaciones 
                          por correo electrónico. 

  RF-012.04               El sistema deberá       P1
                          permitir marcar         
                          notificaciones como     
                          leídas.                 

  RF-012.05               El sistema deberá       P2
                          permitir configurar     
                          recordatorios y         
                          alertas.                

  RF-012.06               El sistema deberá       P2
                          registrar el resultado  
                          del envío de            
                          notificaciones          
                          externas.               
  -----------------------------------------------------------------------

### RF-013. Reportes y analítica

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-013.01               El sistema deberá       P1
                          ofrecer reportes por    
                          módulo.                 

  RF-013.02               Los reportes deberán    P1
                          permitir filtros por    
                          periodo, área,          
                          responsable y estado,   
                          según el contexto.      

  RF-013.03               El sistema deberá       P1
                          permitir exportar       
                          reportes a Excel o CSV. 

  RF-013.04               El sistema deberá       P2
                          permitir exportar       
                          reportes a PDF cuando   
                          corresponda.            

  RF-013.05               El sistema deberá       P1
                          ofrecer indicadores de  
                          tiempos de aprobación y 
                          cumplimiento.           

  RF-013.06               El sistema deberá       P2
                          permitir consultar      
                          tendencias históricas.  

  RF-013.07               El sistema deberá       P0
                          aplicar las mismas      
                          reglas de autorización  
                          de datos utilizadas en  
                          los módulos operativos. 
  -----------------------------------------------------------------------

### RF-014. Asistente de inteligencia artificial

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-014.01               El sistema podrá        P3
                          ofrecer un asistente    
                          que responda preguntas  
                          sobre información       
                          empresarial autorizada. 

  RF-014.02               El asistente deberá     P0
                          respetar los permisos   
                          del usuario que realiza 
                          la consulta.            

  RF-014.03               El asistente deberá     P1
                          fundamentar sus         
                          respuestas en datos o   
                          documentos disponibles  
                          y señalar cuando no     
                          exista información      
                          suficiente.             

  RF-014.04               El asistente podrá      P3
                          resumir solicitudes,    
                          documentos y reportes.  

  RF-014.05               El asistente podrá      P3
                          identificar tendencias  
                          y anomalías para        
                          revisión humana.        

  RF-014.06               El asistente no deberá  P0
                          aprobar, rechazar ni    
                          ejecutar operaciones    
                          sensibles sin           
                          autorización explícita  
                          y controles del         
                          sistema.                

  RF-014.07               El sistema deberá       P2
                          registrar las           
                          interacciones con IA    
                          cuando sea necesario    
                          para auditoría y        
                          cumplimiento.           
  -----------------------------------------------------------------------

### RF-015. Auditoría y trazabilidad

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-015.01               El sistema deberá       P0
                          registrar operaciones   
                          relevantes de creación, 
                          modificación,           
                          eliminación y           
                          aprobación.             

  RF-015.02               Cada evento de          P0
                          auditoría deberá        
                          incluir usuario, fecha, 
                          acción, entidad y       
                          resultado.              

  RF-015.03               El sistema deberá       P1
                          conservar valores       
                          anteriores y nuevos     
                          para cambios            
                          relevantes, cuando sea  
                          técnicamente aplicable. 

  RF-015.04               Los usuarios de negocio P0
                          no deberán poder        
                          modificar ni eliminar   
                          registros de auditoría. 

  RF-015.05               El sistema deberá       P1
                          permitir consultar y    
                          filtrar auditorías      
                          según permisos.         

  RF-015.06               El sistema deberá       P1
                          registrar intentos      
                          relevantes de acceso    
                          denegado.               
  -----------------------------------------------------------------------

### RF-016. Integraciones

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-016.01               El sistema deberá       P2
                          exponer API documentada 
                          para integraciones      
                          autorizadas.            

  RF-016.02               El sistema podrá        P2
                          integrarse con          
                          Microsoft 365 y Google  
                          Workspace.              

  RF-016.03               El sistema podrá        P2
                          integrarse con          
                          herramientas de         
                          automatización como     
                          n8n.                    

  RF-016.04               El sistema deberá       P0
                          permitir gestionar      
                          credenciales de         
                          integración de forma    
                          segura.                 

  RF-016.05               El sistema deberá       P2
                          registrar solicitudes y 
                          errores de integración. 

  RF-016.06               Las integraciones       P1
                          deberán respetar        
                          límites de consumo y    
                          controles de            
                          autorización.           
  -----------------------------------------------------------------------

### RF-017. Administración SaaS y suscripciones

  -----------------------------------------------------------------------
  ID                      Requerimiento           Prioridad
  ----------------------- ----------------------- -----------------------
  RF-017.01               El superadministrador   P2
                          deberá poder crear y    
                          administrar planes      
                          comerciales.            

  RF-017.02               El sistema deberá       P2
                          asociar límites y       
                          funcionalidades a cada  
                          plan.                   

  RF-017.03               El sistema deberá       P2
                          controlar altas,        
                          renovaciones,           
                          suspensiones y          
                          cancelaciones de        
                          suscripciones.          

  RF-017.04               El sistema deberá       P2
                          mostrar a cada empresa  
                          su plan y consumo.      

  RF-017.05               El sistema deberá       P2
                          aplicar las             
                          restricciones del plan  
                          sin comprometer la      
                          integridad de los       
                          datos.                  

  RF-017.06               El sistema podrá        P3
                          integrarse con una      
                          pasarela de pagos.      
  -----------------------------------------------------------------------

## 6. Requerimientos no funcionales

  ---------------------------------------------------------------------------
  ID                Categoría           Requerimiento       Prioridad
  ----------------- ------------------- ------------------- -----------------
  RNF-001           Seguridad           Todo tráfico entre  P0
                                        cliente y servidor  
                                        deberá utilizar     
                                        HTTPS/TLS.          

  RNF-002           Seguridad           Las contraseñas     P0
                                        deberán almacenarse 
                                        mediante algoritmos 
                                        seguros de hash,    
                                        nunca en texto      
                                        plano.              

  RNF-003           Seguridad           La autorización     P0
                                        deberá validarse en 
                                        el backend; ocultar 
                                        opciones en la      
                                        interfaz no será    
                                        suficiente.         

  RNF-004           Seguridad           Se deberá           P0
                                        garantizar el       
                                        aislamiento de      
                                        datos entre         
                                        empresas en todas   
                                        las consultas y     
                                        operaciones.        

  RNF-005           Seguridad           Se deberán aplicar  P0
                                        controles contra    
                                        vulnerabilidades    
                                        web comunes, como   
                                        inyección, XSS y    
                                        CSRF cuando         
                                        corresponda.        

  RNF-006           Seguridad           Se deberán proteger P0
                                        secretos, tokens y  
                                        credenciales        
                                        mediante un gestor  
                                        seguro de secretos. 

  RNF-007           Seguridad           Se deberán definir  P0
                                        políticas de        
                                        sesión, expiración  
                                        y revocación de     
                                        tokens.             

  RNF-008           Privacidad          El acceso a datos   P0
                                        personales deberá   
                                        limitarse a         
                                        finalidades y roles 
                                        autorizados.        

  RNF-009           Disponibilidad      El servicio deberá  P1
                                        contar con          
                                        monitoreo de        
                                        disponibilidad y    
                                        errores.            

  RNF-010           Rendimiento         Las operaciones     P1
                                        comunes deberán     
                                        responder en un     
                                        objetivo inicial de 
                                        hasta 3 segundos    
                                        bajo carga normal,  
                                        excluyendo procesos 
                                        externos o reportes 
                                        pesados.            

  RNF-011           Escalabilidad       La arquitectura     P1
                                        deberá permitir     
                                        aumentar capacidad  
                                        de aplicación, base 
                                        de datos y          
                                        almacenamiento      
                                        según demanda.      

  RNF-012           Usabilidad          La interfaz deberá  P0
                                        ser consistente,    
                                        intuitiva y         
                                        adecuada para       
                                        usuarios            
                                        administrativos no  
                                        técnicos.           

  RNF-013           Accesibilidad       La interfaz deberá  P1
                                        considerar buenas   
                                        prácticas de        
                                        accesibilidad web,  
                                        tomando WCAG 2.2 AA 
                                        como objetivo.      

  RNF-014           Compatibilidad      La aplicación       P1
                                        deberá funcionar en 
                                        versiones vigentes  
                                        de Chrome, Edge,    
                                        Firefox y Safari.   

  RNF-015           Responsive          La interfaz deberá  P0
                                        adaptarse a         
                                        escritorio,         
                                        tabletas y          
                                        teléfonos móviles.  

  RNF-016           Mantenibilidad      El código deberá    P0
                                        organizarse por     
                                        módulos y           
                                        responsabilidades   
                                        claramente          
                                        definidas.          

  RNF-017           Observabilidad      El sistema deberá   P1
                                        centralizar logs    
                                        técnicos, métricas  
                                        y errores sin       
                                        exponer información 
                                        sensible.           

  RNF-018           Respaldo            Se deberán          P0
                                        implementar copias  
                                        de seguridad        
                                        periódicas y        
                                        procedimientos de   
                                        restauración        
                                        probados.           

  RNF-019           Integridad          Las operaciones     P0
                                        críticas deberán    
                                        utilizar            
                                        transacciones y     
                                        validaciones de     
                                        integridad.         

  RNF-020           Interoperabilidad   Las API deberán     P1
                                        contar con          
                                        contratos           
                                        documentados y      
                                        versionamiento.     

  RNF-021           Localización        La plataforma       P1
                                        deberá soportar     
                                        configuración de    
                                        idioma, moneda,     
                                        zona horaria y      
                                        formatos            
                                        regionales.         

  RNF-022           Retención           Se deberán definir  P1
                                        políticas de        
                                        conservación y      
                                        eliminación de      
                                        datos según         
                                        requisitos legales  
                                        y contractuales.    

  RNF-023           Continuidad         Se deberán          P1
                                        documentar          
                                        objetivos de        
                                        recuperación RPO y  
                                        RTO y probar el     
                                        plan de             
                                        recuperación.       

  RNF-024           Calidad             Se deberán          P0
                                        automatizar pruebas 
                                        unitarias, de       
                                        integración y de    
                                        extremo a extremo   
                                        para los flujos     
                                        críticos.           
  ---------------------------------------------------------------------------

Los objetivos de rendimiento, disponibilidad, RPO y RTO deberán
confirmarse mediante pruebas y acuerdos de nivel de servicio antes de
producción.

## 7. Reglas de negocio iniciales

  -----------------------------------------------------------------------
  ID                                  Regla
  ----------------------------------- -----------------------------------
  RN-001                              Todo registro operativo deberá
                                      pertenecer a una empresa.

  RN-002                              Un usuario solo podrá consultar y
                                      operar sobre empresas a las que
                                      tenga acceso explícito.

  RN-003                              Toda solicitud enviada deberá tener
                                      un identificador único y un estado
                                      válido.

  RN-004                              Una solicitud aprobada o rechazada
                                      deberá conservar el usuario, fecha
                                      y comentario de la decisión.

  RN-005                              Solo usuarios autorizados podrán
                                      aprobar solicitudes.

  RN-006                              Las rutas de aprobación deberán
                                      poder variar según tipo de
                                      solicitud, área, importe u otras
                                      condiciones configuradas.

  RN-007                              Las modificaciones de operaciones
                                      cerradas deberán requerir permisos
                                      especiales y dejar auditoría.

  RN-008                              Los documentos sensibles deberán
                                      heredar o tener controles de acceso
                                      compatibles con el registro
                                      asociado.

  RN-009                              Las notificaciones no deberán
                                      conceder acceso a información que
                                      el destinatario no pueda consultar
                                      en la plataforma.

  RN-010                              Los indicadores deberán calcularse
                                      sobre registros a los que el
                                      usuario tenga autorización de
                                      acceso.

  RN-011                              Las ejecuciones automáticas deberán
                                      ser trazables y controlar
                                      duplicidades.

  RN-012                              La IA no podrá omitir controles de
                                      autorización ni ejecutar decisiones
                                      críticas por iniciativa propia.
  -----------------------------------------------------------------------

## 8. Requerimientos de datos y entidades principales

El modelo de datos deberá contemplar, como mínimo, las siguientes
entidades:

  -----------------------------------------------------------------------
  Entidad                             Descripción
  ----------------------------------- -----------------------------------
  Empresa                             Organización cliente de la
                                      plataforma.

  Suscripción                         Plan, vigencia, estado y límites
                                      contratados.

  Usuario                             Identidad y datos de acceso.

  Rol                                 Conjunto de permisos asignables.

  Permiso                             Acción autorizada sobre un recurso.

  Área                                Unidad organizacional.

  Cargo                               Posición o responsabilidad del
                                      usuario.

  Solicitud                           Registro principal de una petición
                                      administrativa.

  TipoSolicitud                       Definición de formulario y
                                      comportamiento de una solicitud.

  FlujoAprobacion                     Configuración de etapas y reglas de
                                      aprobación.

  Aprobacion                          Decisión registrada en una etapa
                                      del flujo.

  Proveedor                           Tercero que suministra bienes o
                                      servicios.

  OrdenCompra                         Documento de adquisición aprobado.

  Producto                            Bien o material gestionado.

  Almacen                             Ubicación de inventario.

  MovimientoInventario                Entrada, salida, transferencia o
                                      ajuste.

  Activo                              Recurso asignable y controlable.

  Gasto                               Operación de gasto administrativo.

  Presupuesto                         Monto autorizado para un periodo y
                                      unidad de gestión.

  Documento                           Archivo y sus metadatos.

  Tarea                               Actividad asignada a un
                                      responsable.

  Notificacion                        Mensaje generado por un evento.

  ReglaAutomatizacion                 Configuración de disparadores,
                                      condiciones y acciones.

  EjecucionAutomatizacion             Resultado de una ejecución
                                      automática.

  RegistroAuditoria                   Evidencia de una acción realizada.

  Integracion                         Configuración de conexión con
                                      servicios externos.
  -----------------------------------------------------------------------

Las entidades transaccionales deberán incluir, cuando corresponda,
identificador, empresa, estado, fecha de creación, usuario creador,
fecha de modificación y usuario modificador.

## 9. Requerimientos de interfaz y experiencia de usuario

-   La plataforma deberá contar con una pantalla de inicio de sesión.
-   La navegación deberá organizarse por módulos habilitados y permisos.
-   La interfaz deberá incluir menú principal, encabezado, perfil y
    centro de notificaciones.
-   Los listados deberán ofrecer búsqueda, filtros, ordenamiento y
    paginación.
-   Los formularios deberán indicar campos obligatorios y errores de
    validación.
-   Las operaciones críticas deberán solicitar confirmación.
-   Los estados deberán representarse mediante etiquetas consistentes.
-   Las pantallas deberán mostrar mensajes claros para estados vacíos,
    errores y operaciones exitosas.
-   Los usuarios deberán poder acceder al detalle y trazabilidad de los
    registros autorizados.
-   La experiencia móvil deberá permitir, como mínimo, consultar
    registros y atender tareas y aprobaciones.

## 10. MVP recomendado

Para validar el producto con clientes reales, se recomienda limitar la
primera entrega a los siguientes componentes:

  Componente       Alcance del MVP
  ---------------- ----------------------------------------------------
  Multiempresa     Registro de empresas y aislamiento de información.
  Seguridad        Inicio de sesión, usuarios, roles y permisos.
  Organización     Áreas y responsables básicos.
  Dashboard        Resumen de solicitudes y pendientes.
  Solicitudes      Formularios configurables de alcance acotado.
  Aprobaciones     Flujos de uno o dos niveles con historial.
  Documentos       Adjuntos asociados a solicitudes.
  Notificaciones   Centro interno y correo electrónico.
  Auditoría        Registro de eventos críticos.
  Reportes         Listados y exportación básica.

### 10.1 Funcionalidades que se postergan

-   Inventarios y activos avanzados.
-   Gestión presupuestaria completa.
-   Comparación avanzada de cotizaciones.
-   Diseñador visual de flujos.
-   Asistente de IA.
-   Analítica predictiva.
-   Facturación y pasarela de pagos.
-   Integraciones empresariales avanzadas.

### 10.2 Criterios de aceptación generales del MVP

El MVP se considerará aceptable cuando:

1.  Una empresa pueda registrarse y configurar su espacio de trabajo.
2.  El administrador pueda crear usuarios, asignar roles y definir
    áreas.
3.  Los usuarios de una empresa no puedan acceder a los datos de otra,
    incluso manipulando directamente las solicitudes a la API.
4.  Un colaborador pueda crear y enviar una solicitud.
5.  El sistema pueda dirigir la solicitud a los aprobadores
    configurados.
6.  Un aprobador autorizado pueda aprobar, rechazar u observar la
    solicitud.
7.  El solicitante pueda consultar el estado y el historial.
8.  Los documentos adjuntos solo sean accesibles para usuarios
    autorizados.
9.  Las acciones críticas queden registradas en auditoría.
10. El dashboard muestre información consistente con los registros
    operativos.
11. Los flujos críticos superen las pruebas funcionales y de seguridad
    definidas.
12. La plataforma sea usable desde escritorio y dispositivos móviles.

## 11. Arquitectura tecnológica de referencia

La selección definitiva deberá considerar las capacidades del equipo,
costos de operación, soporte y requisitos de integración.

  -----------------------------------------------------------------------
  Capa                    Tecnología de           Responsabilidad
                          referencia              
  ----------------------- ----------------------- -----------------------
  Frontend                Angular + Tailwind CSS  Interfaz web
                                                  responsive.

  Backend                 NestJS o .NET Web API   API, reglas de negocio
                                                  y autorización.

  Base de datos           PostgreSQL              Datos transaccionales.

  Almacenamiento          S3 compatible o         Documentos y archivos.
                          Supabase Storage        

  Automatización          n8n o motor interno     Integraciones y tareas
                                                  automatizadas.

  IA                      Proveedor LLM mediante  Asistente y análisis de
                          capa de abstracción     información.

  Identidad               Proveedor OIDC/OAuth    Autenticación y
                          2.0 o identidad propia  federación.
                          segura                  

  Analítica               Módulo de reportes y,   Indicadores y análisis.
                          posteriormente, BI      
                          externo                 

  Infraestructura         Nube administrada       Despliegue, monitoreo y
                                                  continuidad.
  -----------------------------------------------------------------------

**Recomendación arquitectónica:** iniciar con un monolito modular, API
versionada y separación clara entre dominio, aplicación e
infraestructura. Diseñar el aislamiento multiempresa desde el primer
día. Evaluar microservicios solo cuando existan necesidades demostrables
de escalabilidad, despliegue independiente o autonomía de equipos.

## 12. Seguridad, privacidad y cumplimiento

La solución deberá:

-   Aplicar el principio de mínimo privilegio.
-   Validar autorización en cada operación del backend.
-   Asegurar aislamiento multiempresa en consultas, archivos, reportes,
    tareas y procesos asíncronos.
-   Cifrar comunicaciones y proteger datos almacenados según su
    sensibilidad.
-   Mantener secretos fuera del código fuente.
-   Proteger archivos contra acceso público no autorizado y validar su
    tipo y tamaño.
-   Aplicar límites de solicitudes y controles contra abuso.
-   Registrar eventos de seguridad relevantes.
-   Establecer políticas de retención, exportación y eliminación de
    datos.
-   Evaluar el cumplimiento de la normativa de protección de datos
    personales aplicable en los países donde opere el servicio; para
    Perú, considerar la Ley N.º 29733 y su reglamentación vigente.
-   Definir procedimientos para incidentes de seguridad y solicitudes de
    titulares de datos.

## 13. Riesgos y consideraciones

  -----------------------------------------------------------------------
  Riesgo                  Impacto                 Mitigación propuesta
  ----------------------- ----------------------- -----------------------
  Alcance demasiado       Retrasos y sobrecostos  Construcción
  amplio                                          incremental y MVP
                                                  acotado.

  Reglas de aprobación    Dificultad de           Motor de reglas gradual
  complejas               configuración           y casos de uso
                                                  priorizados.

  Fuga de información     Crítico                 Aislamiento en backend,
  entre empresas                                  base de datos, archivos
                                                  y pruebas de seguridad.

  Dependencia de          Interrupción de         Adaptadores, reintentos
  proveedores externos    servicios               y monitoreo.

  Datos incompletos o     Indicadores incorrectos Validaciones, catálogos
  inconsistentes                                  y reglas de calidad.

  Uso incorrecto de IA    Decisiones erróneas o   Permisos, fuentes
                          exposición de datos     verificables y
                                                  aprobación humana.

  Crecimiento de costos   Menor rentabilidad      Medición de consumo y
  SaaS                                            límites por plan.

  Baja adopción de        Poco valor percibido    Diseño simple,
  usuarios                                        capacitación y
                                                  seguimiento de uso.
  -----------------------------------------------------------------------

## 14. Entregables del proyecto

1.  Documento de visión y alcance.
2.  Catálogo de requerimientos funcionales y no funcionales.
3.  Matriz de actores, roles y permisos.
4.  Diagramas de procesos AS-IS y TO-BE.
5.  Historias de usuario y criterios de aceptación.
6.  Prototipos UX/UI.
7.  Modelo entidad-relación.
8.  Arquitectura lógica y física.
9.  Especificación de API.
10. Plan de pruebas y evidencias.
11. Plan de despliegue y operación.
12. Manual de usuario y administrador.
13. Plan de soporte, continuidad y evolución.

## 15. Decisiones pendientes de validación

Antes de cerrar la especificación se deberán confirmar:

-   Segmento inicial de clientes y sector prioritario.
-   Países de operación y requisitos regulatorios.
-   Cantidad esperada de empresas y usuarios por empresa.
-   Modelo de aislamiento multiempresa en la base de datos.
-   Módulos que formarán parte de la primera versión comercial.
-   Proveedor de identidad y estrategia de autenticación.
-   Proveedor de nube y almacenamiento.
-   Herramienta de automatización y límites de uso.
-   Política de precios y límites por suscripción.
-   Objetivos de disponibilidad, rendimiento, RPO y RTO.
-   Integraciones prioritarias.
-   Idiomas, monedas y zonas horarias requeridas.

------------------------------------------------------------------------

**Nota:** Este documento constituye una línea base inicial de
requerimientos. Los identificadores, prioridades y alcances deberán
revisarse con usuarios clave y convertirse en historias de usuario,
reglas detalladas y criterios de aceptación antes de iniciar el
desarrollo.
