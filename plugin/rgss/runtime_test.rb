require 'tmpdir'
ENGINE = (ARGV[0] || '3').to_i
WIDTH = (ARGV[1] || '640').to_i
HEIGHT = (ARGV[2] || '480').to_i
module Graphics
  def self.update; end
  def self.width; WIDTH; end
  def self.height; HEIGHT; end
end
module Input
  F6=1; B=2; C=3; UP=4; DOWN=5; L=6; R=7; MOUSELEFT=8
  def self.update; end
  def self.trigger?(key); false; end
  def self.press?(key); false; end
  def self.repeat?(key); false; end
  def self.mouse_x; -1; end
  def self.mouse_y; -1; end
end
class Color; def initialize(*args); end; end
class Rect; def initialize(*args); end; end
class Bitmap
  attr_accessor :font
  def initialize(*args); @font=Struct.new(:size,:color).new; end
  def fill_rect(*args); end
  def draw_text(*args); end
  def blt(*args); end
  def dispose; @disposed=true; end
  def disposed?; !!@disposed; end
end
class Sprite
  attr_accessor :bitmap,:z,:x,:y,:visible
  def initialize; end
  def dispose; @disposed=true; end
  def disposed?; !!@disposed; end
end
class Scene_Map; end
class Scene_Battle; end
class Scene_Save; end
class Window_Base; end
Window_Base.class_eval { def draw_actor_mp; end } if ENGINE>=2
module RPG
  class System
    class Terms; end
  end
  module Cache
    def self.icon(name); Bitmap.new; end
  end
end
module Cache
  def self.system(name); Bitmap.new; end
end
if ENGINE==3
  module SceneManager
    def self.scene; $scene; end
    def self.call(scene); $scene=scene.new; end
  end
end
class Game_Variables
  def initialize; @data={}; end
  def [](id); @data.fetch(id,0); end
  def []=(id,v); @data[id]=v; end
end
class Game_Switches
  def initialize; @data={}; end
  def []=(id,v); @data[id]=v; end
  def [](id); !!@data[id]; end
end
class Game_SelfSwitches
  def initialize; @data={}; end
  def []=(id,v); @data[id]=v; end
  def [](id); !!@data[id]; end
end
class Game_Battler
  attr_accessor :hp,:sp,:mp,:tp,:level,:maxhp,:maxsp,:maxmp,:str,:dex,:agi,:int,:atk,:spi
  attr_reader :name,:id
  def initialize(id=1)
    @id=id; @name='Actor'; @hp=100; @mp=20; @sp=20; @tp=0; @maxhp=100; @maxsp=20; @maxmp=20; @level=1; @states=[]; @skills=[]; @params=Array.new(8,10)
    @str=@dex=@agi=@int=@atk=@spi=10
  end
  def mhp; 100; end
  def mmp; 20; end
  def add_state(id,*args); @states << id; end
  def remove_state(id); @states.delete(id); end
  def state?(id); @states.include?(id); end
  def death_state_id; 1; end
  def skills; @skills; end
  def skill_learn?(skill); @skills.include?(ENGINE==1 ? skill : skill.id); end
  def learn_skill(id); @skills << id unless @skills.include?(id); end
  def forget_skill(id); @skills.delete(id); end
  def change_level(level,show); @level=level; end
  def param(id); @params[id]; end
  def add_param(id,n); @params[id]+=n; end
  define_method(:def) { 10 }
  define_method(:def=) { |v| }
end
class Game_Actor < Game_Battler
  attr_accessor :locked,:refuse,:dual
  def equips; @equips ||= Array.new(5); end
  def equip_slots; [0,(@dual || (ENGINE==3 && equips[0] && equips[0].grants_dual)) ? 0 : 1,2,3,4]; end
  def two_swords_style; @dual; end
  def equip_fix?(slot); @locked; end
  def fix_equipment; @locked; end
  def equip_change_ok?(slot); !@locked; end
  def equippable?(o); o && o.name!='Restricted'; end
  [:weapon_id,:armor1_id,:armor2_id,:armor3_id,:armor4_id].each_with_index { |m,i| define_method(m) { equips[i] ? equips[i].id : 0 } }
  def equip(slot,id)
    change_native(slot,id==0 ? nil : (slot==0 ? $data_weapons : $data_armors)[id])
  end
  def change_equip(slot,item); change_native(slot,item); end
  def change_native(slot,item)
    return if @refuse
    previous=equips[slot]
    [[previous,1],[item,-1]].each do |o,delta|
      next unless o
      if ENGINE==1
        $data_weapons[o.id].equal?(o) ? $game_party.gain_weapon(o.id,delta) : $game_party.gain_armor(o.id,delta)
      else
        $game_party.gain_item(o,delta)
      end
    end
    equips[slot]=item
    if ENGINE==2 && slot<2 && item && equips[1-slot] && [item,equips[1-slot]].any? { |o| o.two_handed }
      change_native(1-slot,nil)
    end
    if ENGINE==3 && equips[1] && equips[1].etype_id!=equip_slots[1]
      change_native(1,nil)
    end
  end
end
class Game_Enemy < Game_Battler; end
if ENGINE<3
  Game_Battler.class_eval do
    [:mhp,:mmp,:tp,:tp=,:param,:add_param,:death_state_id].each { |method| remove_method(method) }
    if ENGINE==1
      [:mp,:mp=,:maxmp,:maxmp=,:change_level].each { |method| remove_method(method) }
    end
  end
end
class Party
  attr_accessor :gold
  def initialize; @gold=100; @items={}; end
  def members; [$game_actors[1]]; end
  alias actors members
  def item_number(item); @items.fetch(item,0); end
  def weapon_number(id); item_number([:weapon,id]); end
  def armor_number(id); item_number([:armor,id]); end
  def gain_item(item,n); @items[item]=[[item_number(item)+n,0].max,99].min; end
  def gain_weapon(id,n); gain_item([:weapon,id],n); end
  def gain_armor(id,n); gain_item([:armor,id],n); end
  def gain_gold(n); @gold+=n; end
end
Record=Struct.new(:id,:name,:icon_index,:icon_name,:kind,:etype_id,:two_handed,:grants_dual)
$data_system=Struct.new(:variables,:switches).new(['']+(1..200).map { |i| 'Variable '+i.to_s },['','Switch'])
$data_items=[nil,Record.new(1,'Potion',1,'potion')]
$data_weapons=[nil,Record.new(1,'Sword',2,'sword',nil,0,false),Record.new(2,'Greatsword',0,'',nil,0,true,true),Record.new(3,'Restricted',0,'',nil,0,false)]
$data_armors=[nil,Record.new(1,'Shield',3,'shield',0,1,false)]
$data_actors=[nil,Record.new(1,'Actor',0,'')]
$data_skills=[nil,Record.new(1,'Fire',4,'fire')]
$data_states=[nil,Record.new(1,'KO',5,'state')]
$game_variables=Game_Variables.new; $game_switches=Game_Switches.new; $game_self_switches=Game_SelfSwitches.new
$game_actors=[nil,Game_Actor.new]; $game_party=Party.new
$game_map=Struct.new(:map_id,:events,:need_refresh).new(1,{1=>Object.new},false)
$game_player=Struct.new(:through).new(false)
$game_troop=Struct.new(:members).new([Game_Enemy.new])
$scene=Scene_Map.new
def load_data(path)
  return {1=>Struct.new(:name).new('Map')} if path.include?('MapInfos')
  Struct.new(:width,:height).new(20,20)
end
require_relative 'RPGMToolkit'
def check(value,message); raise message unless value; end
Dir.mktmpdir('rgss-test') do |dir|
 Dir.chdir(dir) do
  check(RPGMToolkit.engine==ENGINE,'engine detection')
  RPGMToolkit.tick
  variables=RPGMToolkit.records(:variables); check(variables.size==200,'catalog')
  r=variables[0]; RPGMToolkit.assign(r,99); check($game_variables[1]==99,'variable write')
  RPGMToolkit.frozen[RPGMToolkit.key(r)]=[r,99]; $game_variables[1]=0; check($game_variables[1]==99,'frozen setter')
  RPGMToolkit.assign(r,10); check($game_variables[1]==10,'editing frozen value')
  switch=RPGMToolkit.records(:switches)[0]; RPGMToolkit.assign(switch,true); check($game_switches[1],'switch')
  local=RPGMToolkit.records(:self_switches)[0]; RPGMToolkit.assign(local,true); check($game_self_switches[local[1]],'local switch')
  [:items,:weapons,:armors].each { |c| item=RPGMToolkit.records(c)[0]; RPGMToolkit.assign(item,5); check(RPGMToolkit.value(item)==5,'inventory '+c.to_s) }
  sword,greatsword,restricted=RPGMToolkit.records(:weapons)
  shield=RPGMToolkit.records(:armors).first
  a=$game_actors[1]
  check(!RPGMToolkit.gear_fits?(a,0,shield) && !RPGMToolkit.gear_fits?(a,0,restricted),'class and slot restrictions')
  RPGMToolkit.equip_gear(a,0,sword)
  check(RPGMToolkit.value(sword)==4 && RPGMToolkit.worn_gear(a)[0]==sword[3],'equip from bag')
  check(!RPGMToolkit.equip_gear(a,0,sword,true) && RPGMToolkit.value(sword)==4,'idempotent equip')
  a.locked=true
  begin; RPGMToolkit.equip_gear(a,0,nil); raise 'lock ignored'; rescue RuntimeError => e; check(e.message==RPGMToolkit.t(:locked),'equipment lock'); end
  a.refuse=true
  stock=RPGMToolkit.value(sword)
  RPGMToolkit.equip_gear(a,0,nil,false,true)
  check(RPGMToolkit.worn_gear(a)[0].nil? && RPGMToolkit.value(sword)==stock+1,'forced removal of cursed item')
  check(!RPGMToolkit.equip_gear(a,0,nil,false,true) && RPGMToolkit.value(sword)==stock+1,'force on empty slot')
  check(a.locked,'lock preserved')
  a.locked=false; a.refuse=false
  RPGMToolkit.equip_gear(a,0,sword)
  a.refuse=true
  begin; RPGMToolkit.equip_gear(a,0,greatsword,true); raise 'refusal ignored'; rescue RuntimeError => e; check(e.message==RPGMToolkit.t(:gear_denied),'gear refusal'); end
  check(RPGMToolkit.value(greatsword)==0 && RPGMToolkit.value(sword)==4,'refund on refusal')
  a.refuse=false; RPGMToolkit.equip_gear(a,1,shield)
  if ENGINE>=2
    RPGMToolkit.assign(shield,99)
    begin; RPGMToolkit.equip_gear(a,0,greatsword,true); raise 'lost shield'; rescue RuntimeError => e; check(e.message==RPGMToolkit.t(:full_bag),'two-handed overflow'); end
    RPGMToolkit.assign(shield,4)
  end
  RPGMToolkit.equip_gear(a,0,greatsword,true)
  check(RPGMToolkit.value(sword)==5 && RPGMToolkit.value(greatsword)==0 && RPGMToolkit.worn_gear(a)[0]==greatsword[3],'create and swap')
  check(RPGMToolkit.value(shield)==5 && RPGMToolkit.worn_gear(a)[1].nil?,'off-hand shield return') if ENGINE>=2
  RPGMToolkit.equip_gear(a,0,nil)
  check(RPGMToolkit.value(greatsword)==1 && RPGMToolkit.worn_gear(a)[0].nil?,'unequip returns exactly one')
  skill=RPGMToolkit.records(:skills)[0]; RPGMToolkit.assign(skill,true); check(RPGMToolkit.value(skill),'skill')
  RPGMToolkit.assign(skill,false); check(!RPGMToolkit.value(skill),'forget skill')
  RPGMToolkit.god=true; $game_actors[1].hp=0; $game_actors[1].add_state(1); check($game_actors[1].hp==100&&!$game_actors[1].state?(1),'godmode')
  enemy=$game_troop.members[0]; RPGMToolkit.set_resource(enemy,:hp,0); check(enemy.hp==0,'enemy HP')
  RPGMToolkit.noclip=true; RPGMToolkit.tick; check($game_player.through,'noclip'); RPGMToolkit.noclip=false; RPGMToolkit.tick; check(!$game_player.through,'restore collision')
  RPGMToolkit.prefs['aliases'][RPGMToolkit.key(r)]=[r[2],'English name']; RPGMToolkit.prefs['english']=true; RPGMToolkit.persist
  RPGMToolkit.instance_variable_set(:@prefs,nil); check(RPGMToolkit.name(r)=='English name','persistent alias')
  RPGMToolkit.export_aliases; RPGMToolkit.prefs['aliases']={}; RPGMToolkit.import_aliases; check(RPGMToolkit.name(r)=='English name','TSV import')
  ui=RPGMToolkit::UI.new
  gear_ui=RPGMToolkit::UI.new
  class << gear_ui
    attr_reader :actions
    alias stock_row row
    def row(label,description=nil,&action)
      (@actions ||= {})[label]=action
      stock_row(label,description,&action)
    end
  end
  gear_ui.mode(:equipment); gear_ui.draw
  gear_ui.actions['1  Arme'].call; gear_ui.draw
  gear_ui.actions.find { |k,v| k.start_with?('#1  Sword') }.last.call; gear_ui.draw
  gear_ui.actions[RPGMToolkit.t(:equip)].call; gear_ui.draw
  check(RPGMToolkit.worn_gear(a)[0]==sword[3],'equipment menu applies selection')
  gear_ui.actions[RPGMToolkit.t(:remove_gear)].call
  gear_ui.back; gear_ui.draw
  check(gear_ui.instance_variable_get(:@mode)==:equipment && RPGMToolkit.worn_gear(a)[0].nil?,'equipment menu returns to actor slots')
  [:home,:editors,:equipment,:resources,:stats,:party,:teleport,:history,:translations,:settings].each do |mode|
    ui.mode(mode); ui.draw
    ui.instance_variable_get(:@buttons).each { |b| check(b[0]>=0&&b[1]>=0&&b[0]+b[2]<=WIDTH&&b[1]+b[3]<=HEIGHT,'clipped button '+mode.to_s) }
  end
  ui.mode(:editors); ui.edit([r]); ui.draw; ui.back; check(ui.instance_variable_get(:@mode)==:editors&&!ui.instance_variable_get(:@done),'modal close')
  RPGMToolkit.prefs['bottom_close']=true
  ui.prompt('X,Y','0,0') {}; ui.draw
  ui.instance_variable_get(:@buttons).each { |b| check(b[0]>=0&&b[1]>=0&&b[0]+b[2]<=WIDTH&&b[1]+b[3]<=HEIGHT,'close recall bounds') }
  ui.back; ui.mode(:home); ui.draw; RPGMToolkit.prefs['bottom_close']=false
  check(ui.instance_variable_get(:@max_scroll)>=0,'modal scrolling')
  safe_map=Struct.new(:map_id,:width,:height,:events,:walls).new(1,5,5,{},[[2,2]])
  def safe_map.passable?(x,y,*args); !walls.include?([x,y]); end
  target=RPGMToolkit.safe_destination(safe_map,2,2); check(target!=[2,2],'safe landing avoids wall')
  safe_map.walls=(0...5).to_a.product((0...5).to_a)-[[2,2]]
  begin
    RPGMToolkit.safe_destination(safe_map,2,2); raise 'isolated cell accepted'
  rescue RuntimeError => e
    check(e.message.include?('No safe position'),'isolated tile refused')
  end
  safe_map.walls=[]
  safe_map.events[1]=Struct.new(:x,:y).new(2,2)
  check(RPGMToolkit.safe_destination(safe_map,2,2)!=[2,2],'event collision')
  safe_map.events={}
  $game_map=safe_map
  $game_temp=Struct.new(:player_transferring,:player_new_map_id,:player_new_x,:player_new_y,:player_new_direction).new(false)
  $game_player=Struct.new(:through,:x,:y,:direction).new(false,1,1,6)
  if ENGINE>1
    def $game_player.reserve_transfer(id,x,y,d); $game_temp.player_transferring=true; $game_temp.player_new_x=x; $game_temp.player_new_y=y; end
    def $game_player.transfer?; $game_temp.player_transferring; end
  end
  RPGMToolkit.save_place('Home')
  RPGMToolkit.transfer(1,3,3)
  check(RPGMToolkit.prefs['last_location'].empty?,'history waits for transfer')
  RPGMToolkit.finish_travel; check(RPGMToolkit.prefs['last_location'].empty?,'pending transfer not complete')
  $game_player.x=3; $game_player.y=3; $game_temp.player_transferring=false; RPGMToolkit.finish_travel
  check(RPGMToolkit.prefs['last_location'][1,4]==[1,1,1,6],'origin saved after arrival')
  RPGMToolkit.instance_variable_set(:@prefs,nil)
  check(RPGMToolkit.prefs['places'][0][0]=='Home','saved location persists')
  check(RPGMToolkit.prefs['last_location'][2]==1,'last location persists')
  $game_system=Object.new
  RPGMToolkit.instance_variable_set(:@prefs,nil)
  RPGMToolkit.prefs['language']='en'
  RPGMToolkit.persist
  ui=RPGMToolkit::UI.new
  ui.mode(:shortcuts)
  ui.draw
  click=ui.instance_variable_get(:@buttons)[1][4]
  click.call
  check(RPGMToolkit.prefs['shortcuts']==[:editors],'pin first section')
  ui.draw; ui.instance_variable_get(:@buttons)[1][4].call
  check(RPGMToolkit.prefs['shortcuts'].empty?,'unpin first section')
  RPGMToolkit.prefs['shortcuts']=[:teleport]
  RPGMToolkit.persist
  RPGMToolkit.instance_variable_set(:@prefs,nil)
  check(RPGMToolkit.prefs['shortcuts']==[:teleport],'restore pinned teleport')
  saved_system=Marshal.dump($game_system)
  file=RPGMToolkit.preference_path
  check(File.file?(file+'.bak'),'previous preferences kept')
  File.open(file,'wb') { |f| f.write('incomplete') }
  RPGMToolkit.instance_variable_set(:@prefs,nil)
  $game_system=Marshal.load(saved_system)
  check(RPGMToolkit.prefs['language']=='en' && RPGMToolkit.prefs['places'][0][0]=='Home','game save restores newer preferences after an interrupted write')
  $game_variables=Game_Variables.new; RPGMToolkit.tick; check(RPGMToolkit.frozen.empty?&&!RPGMToolkit.god,'new game isolation')
  puts "RGSS#{ENGINE}: runtime, persistence, controls and geometry passed"
 end
end
